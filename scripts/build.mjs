#!/usr/bin/env node
// Generates every derived file from skillpack.json, skillpack.lock.json and the skills on disk:
// Claude Code and Codex marketplace/plugin manifests, plugin .mcp.json files,
// THIRD_PARTY_NOTICES.md and the skill tables in README.md.
//
//   node scripts/build.mjs          write the files
//   node scripts/build.mjs --check  exit 1 if any generated file is out of date
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT, allSkills, loadLock, loadManifest, parseArgs, readSkill, rel, repoUrl,
  shortDescription, toJSON, writeIfChanged,
} from './lib.mjs';

const README_START = '<!-- skills:start -->';
const README_END = '<!-- skills:end -->';

function author(manifest) {
  return { name: manifest.owner.name, ...(manifest.owner.url ? { url: manifest.owner.url } : {}) };
}

function pluginLicense(manifest, lock, plugin) {
  const licenses = new Set();
  for (const skill of plugin.skills) {
    if (skill.local) licenses.add(manifest.license);
    else licenses.add(lock.skills[`${plugin.name}/${skill.name}`]?.license ?? 'UNKNOWN');
  }
  return [...licenses].sort().join(' AND ');
}

function claudeMarketplace(manifest) {
  const plugins = manifest.plugins.map((plugin) => ({
    name: plugin.name,
    source: `./plugins/${plugin.name}`,
    description: plugin.description,
    version: manifest.version,
    author: author(manifest),
    category: plugin.category,
    keywords: plugin.keywords,
  }));
  for (const ext of manifest.external) {
    const source = manifest.sources[ext.source];
    plugins.push({
      name: ext.name,
      source: ext.claudeSource,
      description: ext.description,
      category: ext.category,
      homepage: repoUrl(source.repo),
      ...(ext.claudeSkills ? { strict: false, skills: ext.claudeSkills } : {}),
    });
  }
  return {
    name: manifest.name,
    owner: author(manifest),
    metadata: { description: manifest.description, version: manifest.version },
    plugins,
  };
}

function claudePlugin(manifest, lock, plugin) {
  return {
    name: plugin.name,
    version: manifest.version,
    description: plugin.description,
    author: author(manifest),
    homepage: manifest.repository,
    repository: manifest.repository,
    license: pluginLicense(manifest, lock, plugin),
    keywords: plugin.keywords,
    ...(plugin.privacyPolicyUrl ? { privacyPolicyUrl: plugin.privacyPolicyUrl } : {}),
  };
}

const CODEX_PROMPTS = {
  'ux-css': [
    'Use $ux-css-workflow to plan this landing page from brief to launch',
    'Use $css-motion to add a pinned horizontal scroll section',
    'Use $visual-qa to check localhost:3000 at every breakpoint',
  ],
  'ux-css-webflow': [
    'Build this Figma frame in my Webflow site',
    'Add a scroll interaction to the hero in Webflow',
    'Audit accessibility on my Webflow homepage',
  ],
};

function codexPlugin(manifest, lock, plugin) {
  return {
    name: plugin.name,
    version: manifest.version,
    description: plugin.description,
    author: author(manifest),
    homepage: manifest.repository,
    repository: manifest.repository,
    license: pluginLicense(manifest, lock, plugin),
    keywords: plugin.keywords,
    skills: './skills/',
    ...(plugin.mcpServers ? { mcpServers: './.mcp.json' } : {}),
    interface: {
      displayName: plugin.displayName,
      shortDescription: shortDescription(plugin.description, 80),
      longDescription: plugin.description,
      developerName: manifest.owner.name,
      category: 'Productivity',
      capabilities: ['Interactive', 'Read', 'Write'],
      websiteURL: manifest.repository,
      ...(plugin.privacyPolicyUrl ? { privacyPolicyURL: plugin.privacyPolicyUrl } : {}),
      ...(plugin.termsOfServiceUrl ? { termsOfServiceURL: plugin.termsOfServiceUrl } : {}),
      defaultPrompt: CODEX_PROMPTS[plugin.name] ?? [],
      brandColor: '#4F46E5',
    },
  };
}

function codexMarketplace(manifest) {
  return {
    name: manifest.name,
    interface: { displayName: manifest.displayName },
    plugins: manifest.plugins.map((plugin) => ({
      name: plugin.name,
      source: { source: 'local', path: `./plugins/${plugin.name}` },
      policy: { installation: 'AVAILABLE', authentication: plugin.mcpServers ? 'ON_USE' : 'ON_INSTALL' },
      category: 'Productivity',
    })),
  };
}

function sourceLabel(manifest, skill) {
  if (skill.local) return 'this pack';
  return `[${manifest.sources[skill.source].repo}](${repoUrl(manifest.sources[skill.source].repo)})`;
}

function readmeBlock(manifest) {
  const lines = [README_START, ''];
  for (const plugin of manifest.plugins) {
    lines.push(`### \`${plugin.name}\` (${plugin.skills.length} skills)`, '', plugin.description, '');
    lines.push('| Skill | From | What it does |', '| --- | --- | --- |');
    for (const skill of allSkills(manifest).filter((s) => s.plugin === plugin.name)) {
      const { data } = readSkill(skill.dir);
      const description = shortDescription(data?.description ?? '(missing SKILL.md)').replace(/\|/g, '\\|');
      lines.push(`| \`${skill.name}\` | ${sourceLabel(manifest, skill)} | ${description} |`);
    }
    lines.push('');
  }
  for (const ext of manifest.external) {
    const names = ext.skills.map((p) => `\`${path.posix.basename(p)}\``).join(', ');
    const scope = ext.claudeSkills ? `Skills: ${names}.` : `The plugin brings the full upstream set. \`--with-figma\` installs the ones for UI work: ${names}.`;
    lines.push(`### \`${ext.name}\` (installed from ${manifest.sources[ext.source].repo})`, '', ext.description, '', scope, '');
  }
  if (manifest.excluded?.length) {
    lines.push('### Left out on purpose', '', '| From | Skills | Why |', '| --- | --- | --- |');
    for (const ex of manifest.excluded) {
      const cell = (text) => String(text).replace(/\|/g, '\\|');
      lines.push(`| ${manifest.sources[ex.source]?.repo ?? ex.source} | ${cell(ex.skill)} | ${cell(ex.reason)} |`);
    }
    lines.push('');
  }
  lines.push(README_END);
  return lines.join('\n');
}

function notices(manifest, lock) {
  const out = [
    '# Third-party notices',
    '',
    '<!-- Generated by scripts/build.mjs from skillpack.json and skillpack.lock.json. Do not edit by hand. -->',
    '',
    'This pack redistributes unmodified copies of the skills listed below. Each vendored skill folder keeps the upstream license text (`LICENSE.txt`, plus `NOTICE.txt` where upstream has one) and an `UPSTREAM.md` that names the exact source commit.',
    '',
    'Original skills and scripts written for this pack are covered by the MIT license in [LICENSE](LICENSE).',
    '',
  ];
  const vendored = allSkills(manifest).filter((s) => !s.local);
  for (const [id, source] of Object.entries(manifest.sources)) {
    if (source.vendor === false) continue;
    const skills = vendored.filter((s) => s.source === id);
    if (!skills.length) continue;
    const locked = lock.sources[id];
    const licenses = [...new Set(skills.map((s) => lock.skills[s.key]?.license ?? 'UNKNOWN'))].sort();
    out.push(`## ${source.repo}`, '');
    out.push(`- Source: ${repoUrl(source.repo)}${locked ? ` at commit \`${locked.commit}\`` : ''}`);
    out.push(`- License: ${licenses.join(', ')}`);
    if (source.note) out.push(`- Note: ${source.note}`);
    out.push(`- Skills: ${skills.map((s) => `\`${s.plugin}/${s.name}\``).join(', ')}`, '');
  }
  out.push('## Not redistributed', '');
  for (const [, source] of Object.entries(manifest.sources)) {
    if (source.vendor !== false) continue;
    out.push(`- ${source.repo}: ${source.note} Terms: ${source.terms}`);
  }
  out.push('');
  return out.join('\n');
}

export function generate() {
  const manifest = loadManifest();
  const lock = loadLock();
  const files = [];
  files.push([path.join(ROOT, '.claude-plugin', 'marketplace.json'), toJSON(claudeMarketplace(manifest))]);
  files.push([path.join(ROOT, '.agents', 'plugins', 'marketplace.json'), toJSON(codexMarketplace(manifest))]);
  for (const plugin of manifest.plugins) {
    const base = path.join(ROOT, 'plugins', plugin.name);
    files.push([path.join(base, '.claude-plugin', 'plugin.json'), toJSON(claudePlugin(manifest, lock, plugin))]);
    files.push([path.join(base, '.codex-plugin', 'plugin.json'), toJSON(codexPlugin(manifest, lock, plugin))]);
    if (plugin.mcpServers) files.push([path.join(base, '.mcp.json'), toJSON({ mcpServers: plugin.mcpServers })]);
  }
  files.push([path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), notices(manifest, lock)]);
  const readmePath = path.join(ROOT, 'README.md');
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, 'utf8');
    const start = readme.indexOf(README_START);
    const end = readme.indexOf(README_END);
    if (start !== -1 && end > start) {
      files.push([readmePath, readme.slice(0, start) + readmeBlock(manifest) + readme.slice(end + README_END.length)]);
    }
  }
  return files;
}

export function build({ check = false } = {}) {
  const stale = [];
  for (const [file, content] of generate()) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current === content) continue;
    stale.push(rel(file));
    if (!check) writeIfChanged(file, content);
  }
  return stale;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2), { check: 'boolean' });
  const stale = build({ check: args.check });
  if (args.check) {
    if (stale.length) {
      console.error(`Out of date (run node scripts/build.mjs):\n  ${stale.join('\n  ')}`);
      process.exit(1);
    }
    console.log('Generated files are up to date.');
  } else {
    console.log(stale.length ? `Wrote:\n  ${stale.join('\n  ')}` : 'Nothing to change.');
  }
}
