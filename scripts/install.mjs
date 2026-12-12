#!/usr/bin/env node
// Install the pack's skills as plain skill folders, for agents without plugin support
// or for people who prefer loose skills. Claude Code and Codex users can use the plugin
// marketplaces instead (see README).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadManifest, readSkill, copyDir, git, repoUrl, parseArgs, shortDescription, isInside, toJSON } from './lib.mjs';

const HELP = `Usage: node scripts/install.mjs [options]

Where
  --agent <list>   claude, codex, agents (comma separated). Default: claude
                   claude: ~/.claude/skills   codex: $CODEX_HOME/skills (~/.codex/skills)
                   agents: ~/.agents/skills (shared folder several agents read)
  --project        Install into the current project instead of your home folder:
                   .claude/skills, .codex/skills or .agents/skills
  --dir <path>     Install into this skills folder instead, for any other agent
  --codex-plugins  Install whole plugins for Codex: copies them to ~/plugins and lists them
                   in ~/.agents/plugins/marketplace.json (skills plus MCP server config)

What
  --plugin <list>  ux-css, ux-css-webflow or all. Default: ux-css
  --skill <list>   Only these skills, by folder name
  --with-figma     Also download Figma's skills from figma/mcp-server-guide.
                   The Figma Developer Terms apply to them.

How
  --link           Symlink to this checkout instead of copying, so git pull updates them
  --force          Replace a skill folder with the same name that this installer did not create
  --dry-run        Show what would happen, change nothing
  --list           List the skills and what is installed where
  --uninstall      Remove what this installer installed in the target
  --help           Show this help`;

const MARKER = '.skillpack.json'; // written inside each copied skill folder
const RECORD = '.ux-css-skillpack.json'; // written in the target folder
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const FIGMA_TERMS = 'https://www.figma.com/legal/developer-terms/';

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function list(value) {
  return String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function targetsFor(opts) {
  if (opts.dir) return [{ agent: 'custom', dir: path.resolve(opts.dir) }];
  const agents = list(opts.agent ?? 'claude');
  const base = opts.project ? process.cwd() : os.homedir();
  return agents.map((agent) => {
    if (agent === 'claude') {
      const home = !opts.project && process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(base, '.claude');
      return { agent, dir: path.join(home, 'skills') };
    }
    if (agent === 'codex') {
      const home = !opts.project && process.env.CODEX_HOME ? path.resolve(process.env.CODEX_HOME) : path.join(base, '.codex');
      return { agent, dir: path.join(home, 'skills') };
    }
    if (agent === 'agents') return { agent, dir: path.join(base, '.agents', 'skills') };
    return fail(`unknown agent "${agent}". Use claude, codex or agents, or --dir <path> for another tool.`);
  });
}

function selectPlugins(manifest, opts) {
  const names = manifest.plugins.map((p) => p.name);
  let plugins = list(opts.plugin ?? 'ux-css');
  if (plugins.includes('all')) plugins = names;
  for (const p of plugins) if (!names.includes(p)) fail(`unknown plugin "${p}". Available: ${names.join(', ')}, all`);
  return plugins;
}

function selectSkills(manifest, opts) {
  const plugins = selectPlugins(manifest, opts);
  let skills = manifest.plugins
    .filter((p) => plugins.includes(p.name))
    .flatMap((p) => p.skills.map((s) => ({ name: s.name, plugin: p.name, src: path.join(ROOT, 'plugins', p.name, 'skills', s.name) })));
  if (opts.skill) {
    const wanted = list(opts.skill);
    const all = manifest.plugins.flatMap((p) => p.skills.map((s) => ({ name: s.name, plugin: p.name, src: path.join(ROOT, 'plugins', p.name, 'skills', s.name) })));
    for (const w of wanted) if (!all.some((s) => s.name === w)) fail(`unknown skill "${w}". Run with --list to see them.`);
    skills = all.filter((s) => wanted.includes(s.name));
  }
  return skills;
}

function readRecord(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, RECORD), 'utf8')); } catch { return { pack: null, installed: {} }; }
}

function writeRecord(dir, record, manifest, dryRun) {
  if (dryRun) return;
  const file = path.join(dir, RECORD);
  if (!Object.keys(record.installed).length) { fs.rmSync(file, { force: true }); return; }
  fs.writeFileSync(file, toJSON({ pack: manifest.name, version: manifest.version, repository: manifest.repository, installed: record.installed }));
}

function lstat(p) {
  try { return fs.lstatSync(p); } catch { return null; }
}

// A folder is ours when it is a link into this checkout, a link we recorded (it may be broken
// after the checkout moved), or a copy carrying our marker.
function ownership(dest, manifest, record) {
  const st = lstat(dest);
  if (!st) return 'absent';
  if (st.isSymbolicLink()) {
    let real = null;
    try { real = fs.realpathSync(dest); } catch { /* broken link */ }
    if (real && isInside(real, ROOT)) return 'ours';
    return !real && record?.installed[path.basename(dest)]?.mode === 'link' ? 'ours' : 'foreign';
  }
  try {
    const marker = JSON.parse(fs.readFileSync(path.join(dest, MARKER), 'utf8'));
    return marker.pack === manifest.name ? 'ours' : 'foreign';
  } catch {
    return 'foreign';
  }
}

function remove(dest) {
  const st = lstat(dest);
  if (!st) return;
  if (st.isSymbolicLink()) {
    try { fs.unlinkSync(dest); } catch { fs.rmdirSync(dest); } // Windows junctions
  } else {
    fs.rmSync(dest, { recursive: true, force: true });
  }
}

function installOne({ name, src, plugin, source, boundary, entry = 'SKILL.md' }, target, mode, manifest, opts, record, stats) {
  if (!NAME_RE.test(name)) fail(`refusing odd name "${name}"`);
  if (!fs.existsSync(path.join(src, entry))) fail(`no ${entry} in ${src}`);
  const dest = path.join(target.dir, name);
  const owner = ownership(dest, manifest, record);
  if (owner === 'foreign' && !opts.force) {
    stats.skipped.push(name);
    console.log(`  skip    ${name}: a different folder with this name exists (--force replaces it)`);
    return;
  }
  const verb = owner === 'absent' ? 'add' : owner === 'ours' ? 'update' : 'replace';
  console.log(`  ${verb.padEnd(7)} ${name}${mode === 'link' ? ' (link)' : ''}`);
  stats[verb === 'add' ? 'added' : 'updated'] += 1;
  record.installed[name] = { plugin, mode, source };
  if (opts['dry-run']) return;
  fs.mkdirSync(target.dir, { recursive: true });
  if (mode === 'link') {
    remove(dest);
    fs.symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir');
    return;
  }
  const tmp = path.join(target.dir, `.${name}.tmp-${process.pid}`);
  remove(tmp);
  copyDir(src, tmp, boundary, (msg) => console.warn(msg));
  fs.writeFileSync(path.join(tmp, MARKER), toJSON({ pack: manifest.name, version: manifest.version, plugin, source }));
  remove(dest);
  fs.renameSync(tmp, dest);
}

function fetchFigma(manifest, opts) {
  const src = manifest.sources.figma;
  const external = manifest.external.filter((e) => e.source === 'figma');
  const paths = external.flatMap((e) => e.skills);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-css-skillpack-figma-'));
  console.log(`Downloading ${paths.length} Figma skills from ${src.repo} (${src.ref}) to a temporary folder...`);
  try {
    git(['init', '--quiet'], work);
    git(['remote', 'add', 'origin', repoUrl(src.repo)], work);
    git(['sparse-checkout', 'set', '--no-cone', ...paths.map((p) => `/${p}/`)], work);
    git(['fetch', '--quiet', '--depth', '1', '--filter=blob:none', 'origin', src.ref], work);
    git(['checkout', '--quiet', '--force', '--detach', 'FETCH_HEAD'], work);
  } catch (error) {
    fs.rmSync(work, { recursive: true, force: true });
    fail(`could not download Figma's skills (git and network access to github.com are needed): ${String(error.message).split('\n')[0]}`);
  }
  const commit = git(['rev-parse', 'HEAD'], work).trim();
  const skills = paths.map((p) => ({ name: path.basename(p), plugin: 'figma', src: path.join(work, p), boundary: work, source: `${src.repo}@${commit.slice(0, 12)}` }));
  for (const s of skills) if (!fs.existsSync(path.join(s.src, 'SKILL.md'))) fail(`Figma skill ${s.name} not found upstream at ${path.relative(work, s.src)}`);
  return { work, skills, commit };
}

function printList(manifest, targets) {
  for (const target of targets) {
    console.log(`Target: ${target.dir}`);
    const record = readRecord(target.dir);
    for (const plugin of manifest.plugins) {
      console.log(`\n  ${plugin.name}  ${plugin.displayName}`);
      for (const s of plugin.skills) {
        const dest = path.join(target.dir, s.name);
        const owner = ownership(dest, manifest, record);
        const state = owner === 'ours' ? `installed${record.installed[s.name]?.mode === 'link' ? ' (link)' : ''}` : owner === 'foreign' ? 'name taken by another skill' : '';
        const description = shortDescription(readSkill(path.join(ROOT, 'plugins', plugin.name, 'skills', s.name)).data?.description, 90);
        console.log(`    ${s.name.padEnd(30)} ${state.padEnd(12)} ${description}`);
      }
    }
    const figma = manifest.external.filter((e) => e.source === 'figma').flatMap((e) => e.skills.map((p) => path.basename(p)));
    console.log(`\n  figma (with --with-figma, downloaded from figma/mcp-server-guide)`);
    for (const name of figma) console.log(`    ${name.padEnd(30)} ${ownership(path.join(target.dir, name), manifest, record) === 'ours' ? 'installed' : ''}`);
    console.log('');
  }
}

function notes(manifest, selected, opts, targets) {
  const out = [];
  const plugins = new Set(selected.map((s) => s.plugin));
  if (plugins.has('ux-css-webflow')) {
    out.push('Webflow skills need the Webflow MCP server, https://mcp.webflow.com/mcp.',
      '  Claude Code: claude mcp add --transport http webflow https://mcp.webflow.com/mcp');
  }
  if (plugins.has('figma')) {
    out.push(`The Figma skills belong to Figma and are covered by the Figma Developer Terms: ${FIGMA_TERMS}`,
      'They need the Figma MCP server, https://mcp.figma.com/mcp.',
      '  Claude Code: claude mcp add --transport http figma https://mcp.figma.com/mcp');
    if (targets.some((t) => t.agent === 'claude')) out.push('  In Claude Code the figma plugin from this marketplace sets up the server and skills in one go.');
  }
  if (selected.some((s) => s.name === 'visual-qa' || s.name === 'webapp-testing')) {
    out.push('visual-qa and webapp-testing need Playwright in the project: npm i -D playwright && npx playwright install chromium');
  }
  if (selected.some((s) => s.name === 'playwright-cli')) {
    out.push('playwright-cli uses `npx playwright cli` (Playwright 1.59+) or a global: npm install -g @playwright/cli@latest');
  }
  out.push('Start a new agent session to load the skills.');
  return out;
}

// Codex plugins: ~/plugins/<name> plus an entry in ~/.agents/plugins/marketplace.json,
// where ./plugins/<name> resolves against the home folder.
function codexPlugins(manifest, opts) {
  const home = os.homedir();
  const target = { agent: 'codex-plugins', dir: path.join(home, 'plugins') };
  const marketFile = path.join(home, '.agents', 'plugins', 'marketplace.json');
  let market = { name: 'local-plugins', interface: { displayName: 'Local plugins' }, plugins: [] };
  if (fs.existsSync(marketFile)) {
    try { market = JSON.parse(fs.readFileSync(marketFile, 'utf8')); } catch { fail(`${marketFile} is not valid JSON. Fix it first, nothing was changed.`); }
    if (!Array.isArray(market.plugins)) fail(`${marketFile} has no plugins array. Fix it first, nothing was changed.`);
  }
  const ours = JSON.parse(fs.readFileSync(path.join(ROOT, '.agents', 'plugins', 'marketplace.json'), 'utf8')).plugins;
  const record = readRecord(target.dir);
  const names = opts.uninstall && !opts.plugin ? Object.keys(record.installed) : selectPlugins(manifest, opts);
  const dry = opts['dry-run'] ? '[dry run] ' : '';
  const touched = [];
  if (opts.uninstall) {
    console.log(`${dry}Removing Codex plugins from ${target.dir}`);
    for (const name of names) {
      if (!record.installed[name] || !NAME_RE.test(name)) continue;
      const dest = path.join(target.dir, name);
      if (ownership(dest, manifest, record) === 'foreign') { console.log(`  keep    ${name}: folder no longer matches what was installed`); continue; }
      console.log(`  remove  ${name}`);
      if (!opts['dry-run']) remove(dest);
      delete record.installed[name];
      touched.push(name);
    }
    market.plugins = market.plugins.filter((e) => !(touched.includes(e.name) && e.source?.path === `./plugins/${e.name}`));
  } else {
    if (fs.existsSync(path.join(ROOT, '.git')) === false && opts.link) fail('--link needs a git clone of this repo.');
    console.log(`${dry}Installing Codex plugins into ${target.dir}`);
    const stats = { added: 0, updated: 0, skipped: [] };
    for (const name of names) {
      installOne({ name, plugin: name, src: path.join(ROOT, 'plugins', name), boundary: ROOT, entry: path.join('.codex-plugin', 'plugin.json'), source: `${manifest.repository}@${manifest.version}` }, target, opts.link ? 'link' : 'copy', manifest, opts, record, stats);
      if (stats.skipped.includes(name)) continue;
      const entry = ours.find((e) => e.name === name);
      const at = market.plugins.findIndex((e) => e.name === name);
      if (at === -1) market.plugins.push(entry); else market.plugins[at] = entry;
      touched.push(name);
    }
    console.log(`  ${stats.added} added, ${stats.updated} updated${stats.skipped.length ? `, ${stats.skipped.length} skipped` : ''}`);
  }
  writeRecord(target.dir, record, manifest, opts['dry-run']);
  if (touched.length) {
    console.log(`  ${opts.uninstall ? 'removed' : 'listed'} ${touched.join(', ')} in ${marketFile}`);
    if (!opts['dry-run']) {
      fs.mkdirSync(path.dirname(marketFile), { recursive: true });
      fs.writeFileSync(marketFile, toJSON(market));
    }
  }
  if (!opts.uninstall && touched.length) console.log(`\nRestart Codex and install them from its plugin list, under "${market.interface?.displayName ?? market.name}". They are listed as available, not installed by default.`);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2), {
      agent: 'value', project: 'boolean', dir: 'value', 'codex-plugins': 'boolean', plugin: 'value', skill: 'value', 'with-figma': 'boolean',
      link: 'boolean', force: 'boolean', 'dry-run': 'boolean', list: 'boolean', uninstall: 'boolean', help: 'boolean',
    });
  } catch (error) {
    fail(`${error.message}\n\n${HELP}`);
  }
  if (opts.help) { console.log(HELP); return; }
  if (opts._.length) fail(`unexpected argument "${opts._[0]}"\n\n${HELP}`);
  if (opts.dir && (opts.agent || opts.project)) fail('use either --dir or --agent/--project, not both');
  if (opts['codex-plugins'] && (opts.dir || opts.agent || opts.project || opts.skill || opts['with-figma'] || opts.list)) {
    fail('--codex-plugins works on whole plugins in your home folder: combine it only with --plugin, --link, --force, --dry-run or --uninstall');
  }

  const manifest = loadManifest();
  if (opts['codex-plugins']) { codexPlugins(manifest, opts); return; }
  const targets = targetsFor(opts);

  if (opts.list) { printList(manifest, targets); return; }

  if (opts.uninstall) {
    const filtered = opts.plugin || opts.skill ? new Set(selectSkills(manifest, opts).map((s) => s.name)) : null;
    for (const target of targets) {
      const record = readRecord(target.dir);
      const names = Object.keys(record.installed).filter((n) => !filtered || filtered.has(n) || (opts['with-figma'] && record.installed[n].plugin === 'figma'));
      console.log(`${opts['dry-run'] ? '[dry run] ' : ''}Uninstalling from ${target.dir}`);
      if (!names.length) console.log('  nothing installed by this pack here');
      for (const name of names) {
        if (!NAME_RE.test(name)) continue;
        const dest = path.join(target.dir, name);
        const owner = ownership(dest, manifest, record);
        if (owner === 'foreign') { console.log(`  keep    ${name}: folder no longer matches what was installed`); }
        else {
          if (owner === 'ours') console.log(`  remove  ${name}`);
          if (!opts['dry-run'] && owner === 'ours') remove(dest);
        }
        delete record.installed[name];
      }
      writeRecord(target.dir, record, manifest, opts['dry-run']);
    }
    return;
  }

  const isCheckout = fs.existsSync(path.join(ROOT, '.git'));
  if (opts.link && !isCheckout) fail('--link needs a git clone of this repo. This copy is temporary, so install with copies instead.');
  const mode = opts.link ? 'link' : 'copy';
  const selected = selectSkills(manifest, opts).map((s) => ({ ...s, boundary: ROOT, source: `${manifest.repository}@${manifest.version}` }));

  let figma = null;
  if (opts['with-figma']) {
    figma = fetchFigma(manifest, opts);
    selected.push(...figma.skills);
  }

  try {
    for (const target of targets) {
      console.log(`${opts['dry-run'] ? '[dry run] ' : ''}Installing into ${target.dir}`);
      const record = readRecord(target.dir);
      const stats = { added: 0, updated: 0, skipped: [] };
      for (const skill of selected) installOne(skill, target, skill.plugin === 'figma' ? 'copy' : mode, manifest, opts, record, stats);
      writeRecord(target.dir, record, manifest, opts['dry-run']);
      console.log(`  ${stats.added} added, ${stats.updated} updated${stats.skipped.length ? `, ${stats.skipped.length} skipped` : ''}\n`);
    }
  } finally {
    if (figma) fs.rmSync(figma.work, { recursive: true, force: true });
  }

  for (const line of notes(manifest, selected, opts, targets)) console.log(line);
  if (!opts.plugin && !opts.skill) console.log('Also available: --plugin ux-css-webflow (21 Webflow skills) and --with-figma (Figma\'s own skills).');
}

main();
