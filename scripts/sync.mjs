#!/usr/bin/env node
// Pulls the selected skills from their upstream repos into plugins/<plugin>/skills/<name>,
// records the exact commits in skillpack.lock.json, then regenerates the derived files.
//
//   node scripts/sync.mjs                    sync every vendored source
//   node scripts/sync.mjs --only webflow     sync one source (comma-separate for more)
//   node scripts/sync.mjs --offline          reuse the cached checkouts, no network
//   node scripts/sync.mjs --status           show which sources moved upstream, change nothing
//   node scripts/sync.mjs --check            report vendored skills whose content changed upstream (exit 1), change nothing
//
// Only files are copied. Nothing from upstream is executed.
import fs from 'node:fs';
import path from 'node:path';
import { build } from './build.mjs';
import {
  ALLOWED_LICENSES, LOCK_PATH, ROOT, UPSTREAM_FILE, allSkills, copyDir, detectLicense, findLicenseFile,
  git, hashDir, listFiles, loadLock, loadManifest, parseArgs, readSkill, rel, repoUrl, toJSON, writeIfChanged,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { only: 'string', offline: 'boolean', status: 'boolean', check: 'boolean', cache: 'string', help: 'boolean' });
if (args.help) {
  console.log('Usage: node scripts/sync.mjs [--only <source,...>] [--offline] [--status] [--check] [--cache <dir>]\n  --check  fetch upstream and report vendored skills whose content changed; exit 1 if any did, change nothing');
  process.exit(0);
}

const manifest = loadManifest();
const lock = loadLock();
const cacheRoot = path.resolve(args.cache ?? path.join(ROOT, '.cache', 'sources'));
const vendoredSources = Object.entries(manifest.sources).filter(([, s]) => s.vendor !== false).map(([id]) => id);
const only = args.only ? args.only.split(',').map((s) => s.trim()).filter(Boolean) : vendoredSources;
for (const id of only) {
  if (!manifest.sources[id]) throw new Error(`Unknown source "${id}". Known: ${Object.keys(manifest.sources).join(', ')}`);
  if (manifest.sources[id].vendor === false) throw new Error(`Source "${id}" is never vendored (${manifest.sources[id].note})`);
}

const skillsBySource = new Map();
for (const skill of allSkills(manifest)) {
  if (skill.local) continue;
  if (!skillsBySource.has(skill.source)) skillsBySource.set(skill.source, []);
  skillsBySource.get(skill.source).push(skill);
}

if (args.status) {
  for (const id of vendoredSources) {
    const source = manifest.sources[id];
    const remote = git(['ls-remote', `${repoUrl(source.repo)}.git`, source.ref]).split(/\s+/)[0] || '(ref not found)';
    const pinned = lock.sources[id]?.commit ?? '(not synced)';
    const state = remote === pinned ? 'up to date' : 'upstream moved';
    console.log(`${id.padEnd(11)} ${source.repo.padEnd(24)} ${state.padEnd(15)} pinned ${pinned.slice(0, 12)}  upstream ${remote.slice(0, 12)}`);
  }
  process.exit(0);
}

function checkout(id, source, patterns) {
  const dir = path.join(cacheRoot, source.repo.replace('/', '__'));
  if (!fs.existsSync(path.join(dir, '.git'))) {
    if (args.offline) throw new Error(`No cached checkout for ${source.repo}; run without --offline first`);
    fs.mkdirSync(dir, { recursive: true });
    git(['init', '-q'], dir);
    git(['remote', 'add', 'origin', `${repoUrl(source.repo)}.git`], dir);
  }
  git(['sparse-checkout', 'set', '--no-cone', ...patterns], dir);
  if (!args.offline) {
    console.log(`Fetching ${source.repo}@${source.ref} ...`);
    git(['fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', source.ref], dir);
    git(['checkout', '-q', '--force', '--detach', 'FETCH_HEAD'], dir);
  } else {
    git(['checkout', '-q', '--force'], dir);
  }
  return { dir, commit: git(['rev-parse', 'HEAD'], dir) };
}

function upstreamNote(source, skill, commit, license, added) {
  const url = `${repoUrl(source.repo)}/tree/${commit}/${skill.path}`;
  const extra = added.filter((f) => f !== UPSTREAM_FILE);
  return [
    '# Upstream',
    '',
    `Unmodified copy of \`${skill.path}\` from [${source.repo}](${url}) at commit \`${commit}\`.`,
    '',
    `License: ${license}. See the license file in this folder.${extra.length ? ` Added by this pack from the upstream repo root: ${extra.map((f) => `\`${f}\``).join(', ')}.` : ''}`,
    '',
    'Do not edit files here. `scripts/sync.mjs` replaces this folder on the next sync. To change behavior, fork the skill into a new local skill instead.',
    '',
  ].join('\n');
}

const changes = [];
for (const id of only) {
  const source = manifest.sources[id];
  const skills = skillsBySource.get(id) ?? [];
  if (!skills.length) continue;
  const licenseFiles = source.licenseFiles ?? {};
  const patterns = [...skills.map((s) => `/${s.path}/`), ...Object.keys(licenseFiles).map((f) => `/${f}`)];
  const { dir, commit } = checkout(id, source, patterns);
  lock.sources[id] = { repo: source.repo, ref: source.ref, commit };

  for (const skill of skills) {
    const src = path.join(dir, skill.path);
    if (!fs.existsSync(path.join(src, 'SKILL.md'))) throw new Error(`${source.repo}: ${skill.path}/SKILL.md not found at ${commit}`);
    // Stage outside plugins/ so a failed run never leaves a half-copied skill where agents look.
    const staging = path.join(ROOT, '.cache', 'staging', skill.plugin, skill.name);
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(staging), { recursive: true });
    copyDir(src, staging, dir, (msg) => console.warn(`${skill.key}:${msg}`));

    const added = [];
    if (!findLicenseFile(staging)) {
      for (const [from, to] of Object.entries(licenseFiles)) {
        const file = path.join(dir, from);
        if (!fs.existsSync(file)) throw new Error(`${source.repo}: ${from} not found`);
        if (fs.existsSync(path.join(staging, to))) continue;
        fs.copyFileSync(file, path.join(staging, to));
        added.push(to);
      }
    }
    const licenseFile = findLicenseFile(staging);
    const license = licenseFile ? detectLicense(fs.readFileSync(licenseFile, 'utf8')) : 'NONE';
    if (!ALLOWED_LICENSES.has(license)) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw new Error(`${skill.key}: license is ${license}. Only ${[...ALLOWED_LICENSES].join(', ')} may be vendored.`);
    }
    added.push(UPSTREAM_FILE);
    fs.writeFileSync(path.join(staging, UPSTREAM_FILE), upstreamNote(source, skill, commit, license, added));

    const { data, error } = readSkill(staging);
    if (error || !data?.name || !data?.description) throw new Error(`${skill.key}: bad SKILL.md front matter (${error ?? 'name/description missing'})`);

    const sha256 = hashDir(staging, added);
    const before = lock.skills[skill.key]?.sha256;
    if (args.check) {
      fs.rmSync(staging, { recursive: true, force: true });
      if (before !== sha256) changes.push(`${skill.key}${before ? ' (changed upstream)' : ' (not synced yet)'}`);
      continue;
    }
    fs.rmSync(skill.dir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(skill.dir), { recursive: true });
    fs.renameSync(staging, skill.dir);
    lock.skills[skill.key] = {
      source: id,
      path: skill.path,
      commit,
      license,
      sha256,
      files: listFiles(skill.dir).length,
      added,
    };
    if (before !== sha256) changes.push(`${skill.key}${before ? ' (updated)' : ' (new)'}`);
  }
}

if (args.check) {
  for (const id of only) if (lock.sources[id]) console.log(`${id.padEnd(11)} ${lock.sources[id].repo} upstream @ ${lock.sources[id].commit.slice(0, 12)}`);
  console.log(changes.length ? `Vendored skills that differ from upstream:\n  ${changes.join('\n  ')}\nRun node scripts/sync.mjs to update them.` : 'All vendored skills match upstream.');
  process.exit(changes.length ? 1 : 0);
}

// Drop vendored folders that are no longer in the manifest. Local skills are never touched.
const wanted = new Set(allSkills(manifest).map((s) => s.key));
for (const plugin of fs.readdirSync(path.join(ROOT, 'plugins'))) {
  const skillsRoot = path.join(ROOT, 'plugins', plugin, 'skills');
  if (!fs.existsSync(skillsRoot)) continue;
  for (const name of fs.readdirSync(skillsRoot)) {
    const key = `${plugin}/${name}`;
    const dir = path.join(skillsRoot, name);
    if (wanted.has(key) || !fs.statSync(dir).isDirectory()) continue;
    if (fs.existsSync(path.join(dir, UPSTREAM_FILE))) {
      fs.rmSync(dir, { recursive: true, force: true });
      changes.push(`${key} (removed)`);
    } else {
      console.warn(`Left ${rel(dir)} alone: not in skillpack.json and not vendored.`);
    }
  }
}
for (const key of Object.keys(lock.skills)) if (!wanted.has(key)) delete lock.skills[key];

const ordered = {
  sources: Object.fromEntries(Object.entries(lock.sources).sort(([a], [b]) => a.localeCompare(b))),
  skills: Object.fromEntries(Object.entries(lock.skills).sort(([a], [b]) => a.localeCompare(b))),
};
writeIfChanged(LOCK_PATH, toJSON(ordered));
const generated = build();

for (const id of only) if (lock.sources[id]) console.log(`${id.padEnd(11)} ${lock.sources[id].repo} @ ${lock.sources[id].commit.slice(0, 12)}`);
console.log(changes.length ? `Changed skills:\n  ${changes.join('\n  ')}` : 'No skill changes.');
if (generated.length) console.log(`Regenerated:\n  ${generated.join('\n  ')}`);
