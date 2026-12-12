---
name: visual-qa
description: Responsive visual QA for any web page with Playwright. Screenshots every breakpoint (375 to 1920), finds horizontal overflow and the element causing it, console errors, failed requests, missing alt text, tap targets under 24px, layout shift, and animations that ignore prefers-reduced-motion, then writes an HTML contact sheet. Use after CSS, layout or motion changes, before handing a page to a client, or when asked to check a site on mobile, tablet and desktop.
---

# Visual QA

One command checks a page at every breakpoint and tells you what broke and which element did it. Run it, fix what it reports, run it again until it is clean.

## Run it

`<skill-dir>` is the folder this SKILL.md is in. Run from the project root so the report lands in the project.

```bash
node <skill-dir>/scripts/visual-qa.mjs http://localhost:3000 --reduced-motion
```

- Pass a URL or a local `.html` file. For several pages, pass each full URL in one run.
- Start the dev server first. For a static folder, `npx serve .` works.
- `--reduced-motion` adds a second pass with `prefers-reduced-motion: reduce`. Always use it when the page has motion.
- `--dark` adds a `prefers-color-scheme: dark` pass.
- `--widths 375,768,1440` narrows the run. Default is 375, 768, 1024, 1440, 1920.
- `--browser webkit` gives a rough Safari check. It is not iOS Safari.
- `--strict` exits 1 on errors. Use it in CI.
- `--json` prints the full report to stdout.
- `--help` lists the rest.

Playwright is required. The script finds it in the project, next to the script, or globally. If it is missing:

```bash
npm i -D playwright && npx playwright install chromium
```

Add `qa-report/` to `.gitignore`.

## Read the report

The terminal prints each distinct issue once, with the runs it appeared in (`[all runs]` or `default 375, reduced 375`). The same data is in `qa-report/report.json`, and `qa-report/index.html` is a contact sheet with every screenshot next to its issues. Open the screenshots for anything visual: the checks catch mechanical faults, your eyes catch bad design.

| Level | Check | What it means |
| --- | --- | --- |
| error | Horizontal overflow | The page scrolls sideways. Names the outermost element sticking out and its x range. |
| error | Page error, console error | An uncaught exception or `console.error`. |
| error | Failed request, HTTP status | A 4xx/5xx or network failure. A missing favicon is only info. |
| warn | overflow-x hidden on html/body | Something overflows and is being cut off instead of fixed. |
| warn | Tap target under 24x24 | WCAG 2.5.8 minimum. Checked below 768px. Inline links in text are exempt. |
| warn | Image without alt | Add `alt`, or `alt=""` for decoration. |
| warn | Layout shift over 0.1 | Content jumped while loading. Lists the shifting elements. |
| warn | Still animating with reduced motion | An infinite or long animation ignores the user's setting. |
| warn | No viewport meta, no lang | Basic document setup missing. |
| info | Images without size, h1 count | Layout shift risk, heading structure. |

## Fix loop

Fix errors first, then warnings. Re-run after each round.

**Overflow.** Go to the named element. Usual causes:

- `width: 100vw` includes the scrollbar. Use `100%`, or `100cqi` inside a `container-type: inline-size` parent.
- A `max-content` or long flex/grid child widens its parent track. Give the grid `grid-template-columns: minmax(0, 1fr)` or the child `min-width: 0`.
- Fixed widths, negative margins, or long words and URLs. Use `max-width: 100%` and `overflow-wrap: anywhere`.
- Off-canvas menus and slide-ins parked off screen with `translate`. Make them `position: fixed` (fixed boxes do not widen the page), clip their parent with `overflow: clip`, or keep them `hidden` until opened. `visibility: hidden` does not help: the box still counts.
- Do not paper over it with `overflow-x: hidden`. It hides the bug, and on a wrapper, or on `html` and `body` together, it creates a scroll container that breaks `position: sticky`. If you must clip, use `overflow-x: clip` on the section that overflows.

**Tap targets.** Give icons and small buttons at least 24x24 CSS px of hit area with padding, not a bigger glyph. Aim for 44x44 on primary actions.

**Layout shift.** Give images and video `width` and `height` attributes or an `aspect-ratio`. Reserve space for embeds and late content. Load fonts with `font-display: swap` and a metric-matched fallback.

**Reduced motion.** Wrap motion in `@media (prefers-reduced-motion: no-preference)`, or stop it under `reduce`. Infinite marquees and loops need a pause control anyway (WCAG 2.2.2). The `css-motion` skill has the patterns.

## Limits

- Emulation is not a device. iOS Safari toolbars, `100vh`, safe areas, touch scrolling and hover-on-tap need a real phone before launch.
- Full-page screenshots flatten pinned and scroll-linked sections: sticky stages render once, and scroll-driven animations show one state. Use `--viewport-only`, or drive the page with the `playwright-cli` skill to scroll to exact positions and screenshot each state.
- The script scrolls through the page before checking so lazy images and reveal-on-scroll content load. Use `--no-scroll` to test the untouched first load.
- It checks mechanics, not taste or full accessibility. For a WCAG review on Webflow sites use `accessibility-audit`; for flows behind a login use `playwright-cli` or `webapp-testing`.
