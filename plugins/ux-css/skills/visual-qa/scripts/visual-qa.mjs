#!/usr/bin/env node
// Responsive visual QA with Playwright. Screenshots each page at each width and checks for
// horizontal overflow, console errors, failed requests, missing alt text, small tap targets,
// layout shift and animations that keep running under prefers-reduced-motion.
//
//   node visual-qa.mjs <url|file.html> [more...] [options]
//
// Needs Node 18+ and Playwright (npm i -D playwright && npx playwright install chromium).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HELP = `Usage: node visual-qa.mjs <url|file.html> [more...] [options]

Options
  --widths <list>      Viewport widths, default 375,768,1024,1440,1920
  --height <px>        Viewport height, default 900 (812 below 768px wide)
  --out <dir>          Output folder, default ./qa-report
  --reduced-motion     Add a pass with prefers-reduced-motion: reduce
  --dark               Add a pass with prefers-color-scheme: dark
  --viewport-only      Screenshot the first viewport instead of the full page
  --scale <n>          Device scale factor for screenshots, default 1 (use 2 for crisp review shots)
  --no-scroll          Do not scroll through the page before capturing
  --wait <ms>          Extra wait after load, default 300
  --browser <name>     chromium (default), firefox or webkit
  --strict             Exit 1 when overflow, page errors, console errors or failed requests are found
  --json               Print the full JSON report to stdout
  --help               Show this help`;

function parse(argv) {
  const opts = { urls: [], widths: [375, 768, 1024, 1440, 1920], height: null, out: 'qa-report', reducedMotion: false, dark: false, fullPage: true, scale: 1, scroll: true, wait: 300, browser: 'chromium', strict: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      i += 1;
      return v;
    };
    switch (arg) {
      case '--widths': opts.widths = value().split(',').map((w) => Number.parseInt(w, 10)).filter((w) => w > 0); break;
      case '--height': opts.height = Number.parseInt(value(), 10); break;
      case '--out': opts.out = value(); break;
      case '--reduced-motion': opts.reducedMotion = true; break;
      case '--dark': opts.dark = true; break;
      case '--viewport-only': opts.fullPage = false; break;
      case '--scale': opts.scale = Number.parseFloat(value()); break;
      case '--no-scroll': opts.scroll = false; break;
      case '--wait': opts.wait = Number.parseInt(value(), 10); break;
      case '--browser': opts.browser = value(); break;
      case '--strict': opts.strict = true; break;
      case '--json': opts.json = true; break;
      case '--help': case '-h': console.log(HELP); process.exit(0); break;
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}\n\n${HELP}`);
        opts.urls.push(arg);
    }
  }
  if (!opts.urls.length) throw new Error(`Give at least one URL or HTML file.\n\n${HELP}`);
  if (!['chromium', 'firefox', 'webkit'].includes(opts.browser)) throw new Error(`Unknown browser ${opts.browser}`);
  if (!opts.widths.length) throw new Error('No valid widths given');
  return opts;
}

function loadPlaywright() {
  const bases = [path.join(process.cwd(), 'noop.js'), import.meta.url];
  try { bases.push(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }).trim(), 'noop.js')); } catch { /* npm not on PATH */ }
  for (const base of bases) {
    for (const name of ['playwright', '@playwright/test']) {
      try { return createRequire(base)(name); } catch { /* try next */ }
    }
  }
  console.error('Playwright is not installed. In the project folder run:\n  npm i -D playwright\n  npx playwright install chromium');
  process.exit(2);
}

function toUrl(input) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(input)) return input;
  const file = path.resolve(input);
  if (fs.existsSync(file)) return pathToFileURL(file).href;
  return `http://${input}`;
}

function slug(url) {
  const u = new URL(url);
  const raw = u.protocol === 'file:' ? path.basename(u.pathname) : `${u.host}${u.pathname}${u.search}`;
  return raw.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'page';
}

// Runs inside the page before any script: records layout shifts (Chromium only).
function installObservers() {
  window.__qaShifts = [];
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        window.__qaShifts.push({
          value: entry.value,
          sources: (entry.sources || []).map((s) => s.node).filter(Boolean),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch { /* not supported in this browser */ }
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const root = document.scrollingElement || document.documentElement;
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (let y = 0, guard = 0; y < root.scrollHeight && guard < 200; y += step, guard += 1) {
      window.scrollTo(0, y);
      await sleep(60);
    }
    window.scrollTo(0, root.scrollHeight);
    await sleep(150);
    window.scrollTo(0, 0);
    await sleep(150);
  });
}

// Runs inside the page: collects the layout and accessibility checks.
function collectChecks({ isNarrow, reducedMotion }) {
  const describe = (el) => {
    if (!el || el.nodeType !== 1) return String(el);
    let out = el.tagName.toLowerCase();
    if (el.id) out += `#${el.id}`;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) out += `.${cls.join('.')}`;
    return out;
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const doc = document.documentElement;
  const viewportWidth = doc.clientWidth;
  const result = {};

  result.overflowX = Math.max(0, doc.scrollWidth - viewportWidth);
  const bodyStyle = document.body ? getComputedStyle(document.body) : null;
  result.overflowHiddenOnRoot = [getComputedStyle(doc).overflowX, bodyStyle?.overflowX].some((v) => v === 'hidden' || v === 'clip');
  const clipsX = (el) => {
    const s = getComputedStyle(el);
    return s.overflowX !== 'visible' || s.contain.includes('paint');
  };
  const offenders = [];
  const hunt = result.overflowX > 0 || result.overflowHiddenOnRoot;
  for (const el of hunt && document.body ? document.body.querySelectorAll('*') : []) {
    if (offenders.length >= 12) break;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // Only content past the right edge creates horizontal scroll (LTR pages).
    if (r.right <= viewportWidth + 1) continue;
    if (getComputedStyle(el).position === 'fixed') continue;
    let clipped = false;
    for (let a = el.parentElement; a && a !== document.body && a !== doc; a = a.parentElement) {
      // Fixed elements never add to the page's scrollable area.
      if (getComputedStyle(a).position === 'fixed') { clipped = true; break; }
      if (clipsX(a)) {
        const ar = a.getBoundingClientRect();
        if (ar.right <= viewportWidth + 1 && ar.left >= -1) { clipped = true; break; }
      }
    }
    if (clipped) continue;
    // Report the outermost element that sticks out, not each of its children.
    if (offenders.some((o) => o.el.contains(el))) continue;
    offenders.push({ el, right: Math.round(r.right), left: Math.round(r.left) });
  }
  result.overflowElements = offenders.map((o) => ({ element: describe(o.el), left: o.left, right: o.right, viewport: viewportWidth }));

  const images = [...document.images];
  result.imagesMissingAlt = images.filter((img) => !img.hasAttribute('alt')).slice(0, 10).map((img) => img.currentSrc || img.src || describe(img));
  result.imagesWithoutSize = images.filter((img) => !img.hasAttribute('width') && !img.hasAttribute('height') && getComputedStyle(img).aspectRatio === 'auto').length;

  result.smallTargets = [];
  if (isNarrow) {
    const selector = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [tabindex]:not([tabindex="-1"])';
    for (const el of document.querySelectorAll(selector)) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 24 && r.height >= 24) continue;
      // WCAG 2.5.8 exempts links inside running text.
      if (getComputedStyle(el).display === 'inline' && el.parentElement && [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      result.smallTargets.push({ element: describe(el), text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40), size: `${Math.round(r.width)}x${Math.round(r.height)}` });
      if (result.smallTargets.length >= 15) break;
    }
  }

  result.hasViewportMeta = Boolean(document.querySelector('meta[name="viewport"]'));
  result.lang = doc.getAttribute('lang') || '';
  result.h1Count = document.querySelectorAll('h1').length;
  result.title = document.title;

  const shifts = window.__qaShifts || [];
  result.layoutShift = Math.round(shifts.reduce((sum, s) => sum + s.value, 0) * 1000) / 1000;
  result.layoutShiftSources = [...new Set(shifts.flatMap((s) => s.sources.map(describe)))].slice(0, 6);

  result.motionStillRunning = [];
  if (reducedMotion && document.getAnimations) {
    for (const anim of document.getAnimations()) {
      if (anim.playState !== 'running') continue;
      const timing = anim.effect?.getComputedTiming?.() ?? {};
      const timeDriven = !anim.timeline || anim.timeline instanceof DocumentTimeline;
      if (!timeDriven) continue;
      const long = timing.iterations === Infinity || (timing.activeDuration ?? 0) > 1000;
      if (!long) continue;
      result.motionStillRunning.push({
        name: anim.animationName || anim.transitionProperty || anim.id || anim.constructor.name,
        target: describe(anim.effect?.target),
        iterations: timing.iterations === Infinity ? 'infinite' : timing.iterations,
      });
      if (result.motionStillRunning.length >= 10) break;
    }
  }
  return result;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function issuesFor(r) {
  const out = [];
  if (r.error) out.push(['error', `Could not load: ${r.error}`]);
  if (r.status && r.status >= 400) out.push(['error', `HTTP ${r.status}`]);
  if (r.overflowX > 0) out.push(['error', `Horizontal overflow ${r.overflowX}px: ${r.overflowElements.map((o) => `${o.element} (${o.left}..${o.right})`).join(', ') || 'source not found'}`]);
  for (const e of r.pageErrors ?? []) out.push(['error', `Page error: ${e}`]);
  for (const e of r.consoleErrors ?? []) out.push(['error', `Console error: ${e}`]);
  for (const e of r.failedRequests ?? []) out.push([/\/favicon\.ico(\?|$)/.test(e) ? 'info' : 'error', `Failed request: ${e}`]);
  if (r.overflowHiddenOnRoot && !r.overflowX && r.overflowElements?.length) {
    out.push(['warn', `overflow-x is hidden on html/body and cuts off: ${r.overflowElements.map((o) => `${o.element} (to ${o.right}px)`).join(', ')}`]);
  }
  for (const src of r.imagesMissingAlt ?? []) out.push(['warn', `Image without alt: ${src}`]);
  if (r.imagesWithoutSize) out.push(['info', `${r.imagesWithoutSize} image(s) without width/height or aspect-ratio (layout shift risk)`]);
  for (const t of r.smallTargets ?? []) out.push(['warn', `Tap target ${t.size} under 24x24: ${t.element}${t.text ? ` "${t.text}"` : ''}`]);
  if (r.layoutShift > 0.1) out.push(['warn', `Layout shift ${r.layoutShift} (over 0.1)${r.layoutShiftSources.length ? `: ${r.layoutShiftSources.join(', ')}` : ''}`]);
  for (const m of r.motionStillRunning ?? []) out.push(['warn', `Still animating with reduced motion: ${m.name} on ${m.target} (${m.iterations} iterations)`]);
  if (r.hasViewportMeta === false) out.push(['warn', 'No <meta name="viewport">']);
  if (r.lang === '') out.push(['warn', 'No lang attribute on <html>']);
  if (r.h1Count === 0) out.push(['info', 'No <h1>']);
  if (r.h1Count > 1) out.push(['info', `${r.h1Count} <h1> elements`]);
  return out;
}

function writeContactSheet(outDir, report) {
  const sections = report.pages.map((pageReport) => {
    const variants = Object.entries(pageReport.variants).map(([variant, runs]) => {
      const cells = runs.map((r) => {
        const issues = issuesFor(r);
        const list = issues.length
          ? `<ul>${issues.map(([level, text]) => `<li class="${level}">${escapeHtml(text)}</li>`).join('')}</ul>`
          : '<p class="ok">No issues found</p>';
        const shot = r.screenshot ? `<a href="${escapeHtml(r.screenshot)}"><img loading="lazy" src="${escapeHtml(r.screenshot)}" alt="${escapeHtml(`${pageReport.url} at ${r.width}px, ${variant}`)}"></a>` : '';
        return `<figure><figcaption>${r.width}px</figcaption>${shot}${list}</figure>`;
      }).join('');
      return `<h3>${escapeHtml(variant)}</h3><div class="row">${cells}</div>`;
    }).join('');
    return `<section><h2>${escapeHtml(pageReport.url)}</h2>${variants}</section>`;
  }).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual QA report</title><style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1c1c1e;background:#f4f4f5}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:32px 0 8px;word-break:break-all}h3{font-size:13px;margin:16px 0 8px;color:#52525b}
.row{display:flex;gap:16px;overflow-x:auto;align-items:flex-start;padding-bottom:8px}
figure{margin:0;flex:0 0 260px;background:#fff;border:1px solid #e4e4e7;border-radius:8px;padding:8px}
figcaption{font-weight:600;margin-bottom:6px}img{width:100%;max-height:520px;object-fit:cover;object-position:top;border:1px solid #e4e4e7;border-radius:4px;display:block}
ul{padding-left:16px;margin:8px 0 0}li{margin:2px 0;word-break:break-word}.error{color:#b42318}.warn{color:#a15c07}.info{color:#52525b}.ok{color:#067647;margin:8px 0 0}
</style></head><body><h1>Visual QA report</h1><p>${escapeHtml(report.generatedAt)} · ${escapeHtml(report.browser)} · widths ${report.widths.join(', ')}</p>${sections}</body></html>`;
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
}

async function main() {
  const opts = parse(process.argv.slice(2));
  const playwright = loadPlaywright();
  const outDir = path.resolve(opts.out);
  fs.mkdirSync(outDir, { recursive: true });
  const variants = [['default', {}]];
  if (opts.reducedMotion) variants.push(['reduced-motion', { reducedMotion: 'reduce' }]);
  if (opts.dark) variants.push(['dark', { colorScheme: 'dark' }]);

  let browser;
  try {
    browser = await playwright[opts.browser].launch();
  } catch (err) {
    console.error(`Could not launch ${opts.browser}: ${err.message.split('\n')[0]}\nInstall it with: npx playwright install ${opts.browser}`);
    process.exit(2);
  }

  const report = { generatedAt: new Date().toISOString(), browser: opts.browser, widths: opts.widths, pages: [] };
  for (const input of opts.urls) {
    const url = toUrl(input);
    const pageReport = { url, variants: {} };
    report.pages.push(pageReport);
    for (const [variant, emulation] of variants) {
      pageReport.variants[variant] = [];
      for (const width of opts.widths) {
        const height = opts.height ?? (width < 768 ? 812 : 900);
        const run = { width, height, consoleErrors: [], pageErrors: [], failedRequests: [] };
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: opts.scale, hasTouch: width < 768, ...emulation });
        const page = await context.newPage();
        await page.addInitScript(installObservers);
        page.on('console', (msg) => {
          if (msg.type() !== 'error' || run.consoleErrors.length >= 10) return;
          if (/^Failed to load resource/.test(msg.text())) return;
          run.consoleErrors.push(msg.text().slice(0, 300));
        });
        page.on('pageerror', (err) => { if (run.pageErrors.length < 10) run.pageErrors.push(String(err.message || err).slice(0, 300)); });
        page.on('requestfailed', (req) => { if (run.failedRequests.length < 10) run.failedRequests.push(`${req.failure()?.errorText ?? 'failed'} ${req.url()}`.slice(0, 300)); });
        page.on('response', (res) => { if (res.status() >= 400 && run.failedRequests.length < 10) run.failedRequests.push(`HTTP ${res.status()} ${res.url()}`.slice(0, 300)); });
        try {
          const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
          run.status = response?.status() ?? null;
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
          if (opts.scroll) await scrollThrough(page);
          if (opts.wait > 0) await page.waitForTimeout(opts.wait);
          Object.assign(run, await page.evaluate(collectChecks, { isNarrow: width < 768, reducedMotion: variant === 'reduced-motion' }));
          const shotDir = path.join(outDir, slug(url), variant);
          fs.mkdirSync(shotDir, { recursive: true });
          const shotPath = path.join(shotDir, `${width}.png`);
          await page.screenshot({ path: shotPath, fullPage: opts.fullPage });
          run.screenshot = path.relative(outDir, shotPath).split(path.sep).join('/');
        } catch (err) {
          run.error = err.message.split('\n')[0];
        }
        run.issues = issuesFor(run).map(([level, text]) => ({ level, text }));
        pageReport.variants[variant].push(run);
        await context.close();
      }
    }
  }
  await browser.close();

  fs.writeFileSync(path.join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeContactSheet(outDir, report);

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const order = { error: 0, warn: 1, info: 2 };
    const mark = { error: 'x', warn: '!', info: 'i' };
    let errorCount = 0;
    let warnCount = 0;
    for (const pageReport of report.pages) {
      const runs = Object.entries(pageReport.variants).flatMap(([variant, list]) => list.map((r) => ({ ...r, variant })));
      const grouped = new Map();
      for (const r of runs) {
        for (const issue of r.issues) {
          const key = `${issue.level}\u0000${issue.text}`;
          if (!grouped.has(key)) grouped.set(key, { ...issue, where: [] });
          grouped.get(key).where.push(`${r.variant} ${r.width}`);
        }
      }
      const issues = [...grouped.values()].sort((a, b) => order[a.level] - order[b.level]);
      errorCount += issues.filter((i) => i.level === 'error').length;
      warnCount += issues.filter((i) => i.level === 'warn').length;
      console.log(`\n${pageReport.url}  (${runs.length} runs)`);
      if (!issues.length) console.log('  ok: no issues found');
      for (const issue of issues) {
        const where = issue.where.length === runs.length ? 'all runs' : issue.where.join(', ');
        console.log(`  ${mark[issue.level]} ${issue.text}  [${where}]`);
      }
    }
    console.log(`\n${errorCount} distinct error(s), ${warnCount} distinct warning(s). Screenshots and contact sheet: ${path.join(outDir, 'index.html')}`);
  }
  const blocking = report.pages.some((p) => Object.values(p.variants).some((runs) => runs.some((r) => r.issues.some((i) => i.level === 'error'))));
  process.exit(opts.strict && blocking ? 1 : 0);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(2);
});
