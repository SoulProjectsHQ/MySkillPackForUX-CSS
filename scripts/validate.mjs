#!/usr/bin/env node
// Structural checks for the pack. Runs offline; used locally and in CI.
//
//   node scripts/validate.mjs
//
// Errors fail the run. Warnings flag upstream quirks that are left as they are.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from './build.mjs';
import {
  ALLOWED_LICENSES, ROOT, UPSTREAM_FILE, allSkills, detectLicense, findLicenseFile, hashDir,
  listFiles, loadLock, loadManifest, readSkill, rel,
} from './lib.mjs';

const errors = [];
const warnings = [];
const error = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

const manifest = loadManifest();
const lock = loadLock();
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;

for (const field of ['name', 'version', 'description', 'owner', 'license', 'sources', 'plugins']) {
  if (!manifest[field]) error(`skillpack.json: missing "${field}"`);
}
if (!kebab.test(manifest.name)) error(`skillpack.json: name "${manifest.name}" must be kebab-case`);

const pkgFile = path.join(ROOT, 'package.json');
if (fs.existsSync(pkgFile)) {
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  if (pkg.version !== manifest.version) error(`package.json: version ${pkg.version} does not match skillpack.json ${manifest.version}`);
  for (const bin of Object.values(pkg.bin ?? {})) if (!fs.existsSync(path.join(ROOT, bin))) error(`package.json: bin ${bin} does not exist`);
}

const pluginNames = new Set();
for (const plugin of manifest.plugins) {
  if (!kebab.test(plugin.name)) error(`plugin "${plugin.name}": name must be kebab-case`);
  if (pluginNames.has(plugin.name)) error(`plugin "${plugin.name}" is listed twice`);
  pluginNames.add(plugin.name);
  const names = new Set();
  for (const skill of plugin.skills) {
    if (names.has(skill.name)) error(`${plugin.name}: skill "${skill.name}" is listed twice`);
    names.add(skill.name);
    if (!skill.local && !manifest.sources[skill.source]) error(`${plugin.name}/${skill.name}: unknown source "${skill.source}"`);
    if (!skill.local && manifest.sources[skill.source]?.vendor === false) error(`${plugin.name}/${skill.name}: source "${skill.source}" must never be vendored`);
  }
}
for (const ext of manifest.external ?? []) {
  if (pluginNames.has(ext.name)) error(`external plugin "${ext.name}" clashes with a local plugin name`);
  if (!manifest.sources[ext.source]) error(`external plugin "${ext.name}": unknown source "${ext.source}"`);
}

const LINK = /\]\(([^)#\s]+)(?:#[^)]*)?\)|`((?:scripts|references|assets|templates|examples)\/[^`\s]+)`/g;

for (const skill of allSkills(manifest)) {
  const where = skill.key;
  if (!fs.existsSync(skill.dir)) { error(`${where}: folder ${rel(skill.dir)} is missing${skill.local ? '' : ' (run node scripts/sync.mjs)'}`); continue; }
  const { data, body, error: fmError } = readSkill(skill.dir);
  if (fmError || !data) { error(`${where}: ${fmError ?? 'cannot read SKILL.md'}`); continue; }
  const report = skill.local ? error : warn;
  if (!data.name) error(`${where}: front matter has no name`);
  if (!data.description) error(`${where}: front matter has no description`);
  if (data.description && data.description.length > 1024) report(`${where}: description is ${data.description.length} chars (spec max 1024)`);
  // Upstream namespaced names (webflow-mcp:interactions) are intentional, so only local skills must match their folder.
  if (skill.local && data.name && data.name !== path.basename(skill.dir)) error(`${where}: front matter name "${data.name}" must match the folder name`);
  if (data.name && !/^[a-z0-9:-]{1,64}$/.test(data.name)) report(`${where}: name "${data.name}" should be lowercase letters, digits and hyphens`);

  if (skill.local) {
    const lines = body.split('\n').length;
    if (lines > 500) error(`${where}: SKILL.md body is ${lines} lines (keep it under 500; move detail to references/)`);
    if (fs.existsSync(path.join(skill.dir, UPSTREAM_FILE))) error(`${where}: local skills must not carry ${UPSTREAM_FILE}`);
    for (const match of body.matchAll(LINK)) {
      const target = match[1] ?? match[2];
      if (/^[a-z]+:/i.test(target) || target.startsWith('/') || target.includes('<')) continue;
      if (!fs.existsSync(path.join(skill.dir, target))) error(`${where}: SKILL.md points to ${target}, which does not exist`);
    }
    for (const file of listFiles(skill.dir).filter((f) => /\.(mjs|cjs|js)$/.test(f))) {
      try { execFileSync(process.execPath, ['--check', path.join(skill.dir, file)], { stdio: 'pipe' }); } catch (err) {
        error(`${where}: ${file} has a syntax error\n${String(err.stderr).trim()}`);
      }
    }
    continue;
  }

  const locked = lock.skills[skill.key];
  if (!locked) { error(`${where}: not in skillpack.lock.json (run node scripts/sync.mjs)`); continue; }
  if (locked.source !== skill.source || locked.path !== skill.path) error(`${where}: lock entry points at ${locked.source}:${locked.path}, manifest says ${skill.source}:${skill.path} (run sync)`);
  if (lock.sources[skill.source]?.commit !== locked.commit) error(`${where}: synced from ${locked.commit.slice(0, 12)} but the source is pinned at ${lock.sources[skill.source]?.commit?.slice(0, 12)}`);
  if (!fs.existsSync(path.join(skill.dir, UPSTREAM_FILE))) error(`${where}: ${UPSTREAM_FILE} is missing`);
  const actual = hashDir(skill.dir, locked.added ?? []);
  if (actual !== locked.sha256) error(`${where}: files differ from the synced upstream copy. Vendored skills are read-only; re-run sync or move the change into a local skill.`);
  const licenseFile = findLicenseFile(skill.dir);
  const license = licenseFile ? detectLicense(fs.readFileSync(licenseFile, 'utf8')) : 'NONE';
  if (!ALLOWED_LICENSES.has(license)) error(`${where}: license is ${license}; only ${[...ALLOWED_LICENSES].join(', ')} may be vendored`);
  else if (license !== locked.license) error(`${where}: license ${license} does not match lock (${locked.license})`);
}

// Nothing under plugins/*/skills that the manifest does not know about.
const known = new Set(allSkills(manifest).map((s) => s.key));
for (const plugin of fs.readdirSync(path.join(ROOT, 'plugins'))) {
  if (!pluginNames.has(plugin)) { error(`plugins/${plugin} is not declared in skillpack.json`); continue; }
  const skillsRoot = path.join(ROOT, 'plugins', plugin, 'skills');
  if (!fs.existsSync(skillsRoot)) continue;
  for (const name of fs.readdirSync(skillsRoot)) if (!known.has(`${plugin}/${name}`)) error(`plugins/${plugin}/skills/${name} is not in skillpack.json`);
}

// Figma material must never be committed here.
for (const file of listFiles(path.join(ROOT, 'plugins'))) {
  if (!/(^|\/)licen[cs]e(\.[a-z]+)?$/i.test(file)) continue;
  if (/Figma Developer Terms/i.test(fs.readFileSync(path.join(ROOT, 'plugins', file), 'utf8'))) error(`plugins/${file}: Figma Developer Terms material must not be vendored`);
}

const stale = build({ check: true });
for (const file of stale) error(`${file} is out of date (run node scripts/build.mjs)`);

for (const msg of warnings) console.warn(`warning: ${msg}`);
for (const msg of errors) console.error(`error: ${msg}`);
const count = allSkills(manifest).length;
if (errors.length) {
  console.error(`\n${errors.length} error(s), ${warnings.length} warning(s) across ${count} skills.`);
  process.exit(1);
}
console.log(`OK: ${count} skills in ${manifest.plugins.length} plugins, ${warnings.length} upstream warning(s).`);
