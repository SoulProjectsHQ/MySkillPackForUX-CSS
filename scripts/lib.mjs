// Shared helpers for the skill pack scripts. Node 18+, no dependencies.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST_PATH = path.join(ROOT, 'skillpack.json');
export const LOCK_PATH = path.join(ROOT, 'skillpack.lock.json');
export const ALLOWED_LICENSES = new Set(['Apache-2.0', 'MIT']);
export const UPSTREAM_FILE = 'UPSTREAM.md';

export function readJSON(file, fallback) {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing file: ${rel(file)}`);
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Invalid JSON in ${rel(file)}: ${err.message}`);
  }
}

export function toJSON(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function writeIfChanged(file, content) {
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

export function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/') || '.';
}

export function loadManifest() {
  return readJSON(MANIFEST_PATH);
}

export function loadLock() {
  return readJSON(LOCK_PATH, { sources: {}, skills: {} });
}

export function skillDir(pluginName, skillName) {
  return path.join(ROOT, 'plugins', pluginName, 'skills', skillName);
}

// Every skill entry in the manifest, flattened, with its plugin name and target directory.
export function allSkills(manifest) {
  const out = [];
  for (const plugin of manifest.plugins) {
    for (const skill of plugin.skills) {
      out.push({ ...skill, plugin: plugin.name, key: `${plugin.name}/${skill.name}`, dir: skillDir(plugin.name, skill.name) });
    }
  }
  return out;
}

// Minimal YAML front matter reader: top-level scalars, quoted strings, block scalars
// (| and > with chomping indicators), multi-line plain scalars and one level of nested maps.
export function parseFrontmatter(text) {
  const all = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  if (!/^---\s*$/.test(all[0])) return { data: null, body: all.join('\n'), error: 'No front matter (file must start with ---)' };
  const close = all.findIndex((line, index) => index > 0 && /^---\s*$/.test(line));
  if (close === -1) return { data: null, body: all.join('\n'), error: 'Front matter is not closed with ---' };
  const lines = all.slice(1, close);
  const body = all.slice(close + 1).join('\n');
  const data = {};
  let i = 0;
  const indented = (line) => line === '' || /^\s/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    const m = /^([A-Za-z0-9_.-]+):(?:\s+(.*))?$/.exec(line);
    if (!m) { i += 1; continue; }
    const key = m[1];
    const rest = (m[2] ?? '').trim();
    i += 1;
    const block = [];
    while (i < lines.length && indented(lines[i])) { block.push(lines[i]); i += 1; }
    while (block.length && block[block.length - 1].trim() === '') block.pop();
    if (/^[|>][+-]?$/.test(rest)) {
      const pad = Math.min(...block.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
      const raw = block.map((l) => l.slice(Number.isFinite(pad) ? pad : 0));
      data[key] = rest[0] === '|'
        ? raw.join('\n')
        : raw.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ').replace(/\n\n/g, '\n');
    } else if (rest === '' && block.length) {
      const nested = {};
      for (const l of block) {
        const n = /^\s+([A-Za-z0-9_.-]+):\s*(.*)$/.exec(l);
        if (n) nested[n[1]] = unquote(n[2].trim());
      }
      data[key] = nested;
    } else {
      const joined = [rest, ...block.map((l) => l.trim())].filter(Boolean).join(' ');
      data[key] = unquote(joined);
    }
  }
  return { data, body };
}

function unquote(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value); } catch { return value.slice(1, -1); }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

export function readSkill(dir) {
  const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) return { file, data: null, body: '', error: 'SKILL.md is missing' };
  const { data, body, error } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  return { file, data, body, error };
}

// Sorted list of files under dir, as posix-style relative paths. Symlinks are listed, not followed.
export function listFiles(dir) {
  const out = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(dir, full).split(path.sep).join('/'));
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out.sort();
}

export function hashDir(dir, exclude = []) {
  const skip = new Set(exclude);
  const hash = createHash('sha256');
  for (const file of listFiles(dir)) {
    if (skip.has(file)) continue;
    const full = path.join(dir, file);
    const content = fs.lstatSync(full).isSymbolicLink() ? `symlink:${fs.readlinkSync(full)}` : fs.readFileSync(full);
    hash.update(file).update('\0').update(createHash('sha256').update(content).digest('hex')).update('\n');
  }
  return hash.digest('hex');
}

// Copy a directory tree. Symlinks are resolved: a target inside `boundary` is copied as a
// real file or folder, anything pointing outside it is skipped so no local files leak in.
export function copyDir(src, dest, boundary, warn = console.warn) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isSymbolicLink()) {
      let real;
      try { real = fs.realpathSync(from); } catch { warn(`  skipped broken symlink ${entry.name}`); continue; }
      if (!isInside(real, boundary)) { warn(`  skipped symlink ${entry.name}: points outside the source repo`); continue; }
      if (fs.statSync(real).isDirectory()) copyDir(real, to, boundary, warn);
      else fs.copyFileSync(real, to);
    } else if (entry.isDirectory()) {
      copyDir(from, to, boundary, warn);
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
    }
  }
}

export function isInside(file, dir) {
  const relative = path.relative(path.resolve(dir), path.resolve(file));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function findLicenseFile(dir) {
  if (!fs.existsSync(dir)) return null;
  const name = fs.readdirSync(dir).find((n) => /^licen[cs]e(\.(txt|md))?$/i.test(n));
  return name ? path.join(dir, name) : null;
}

export function detectLicense(text) {
  if (/Figma Developer Terms/i.test(text)) return 'Figma-Developer-Terms';
  if (/Apache License/i.test(text) && /Version 2\.0/i.test(text)) return 'Apache-2.0';
  if (/MIT License/i.test(text) || /Permission is hereby granted, free of charge/i.test(text)) return 'MIT';
  return 'UNKNOWN';
}

export function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

export function repoUrl(repo) {
  return `https://github.com/${repo}`;
}

export function parseArgs(argv, spec) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const [flag, inline] = arg.slice(2).split(/=(.*)/s, 2);
    const kind = spec[flag];
    if (!kind) throw new Error(`Unknown option --${flag}`);
    if (kind === 'boolean') out[flag] = true;
    else {
      const value = inline ?? argv[i + 1];
      if (value === undefined || (inline === undefined && value.startsWith('--'))) throw new Error(`--${flag} needs a value`);
      if (inline === undefined) i += 1;
      out[flag] = value;
    }
  }
  return out;
}

// First sentence of a description, trimmed to a table-friendly length.
export function shortDescription(text, max = 140) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').replace(/\*\*/g, '').trim();
  const sentence = clean.match(/^(.+?[.!?])(\s|$)/)?.[1] ?? clean;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}
