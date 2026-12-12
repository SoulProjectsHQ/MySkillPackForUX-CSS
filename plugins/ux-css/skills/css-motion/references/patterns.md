# Motion patterns: full code

Copy-ready code for the patterns in the css-motion skill. Each one is progressive: without support or with reduced motion you get the finished state. The CSS-only patterns and the pointer scripts are also running in `../assets/motion-demo.html`.

## Contents

1. Tokens
2. Hero load sequence with masked words
3. Clip reveal on scroll
4. Pinned horizontal section with fallbacks
5. Custom cursor
6. Magnetic button
7. Marquee with pause control
8. Dialog entry and exit
9. Accordion height
10. View transitions
11. GSAP: pinned horizontal, effects inside the track, SplitText
12. Lenis
13. Debugging scroll-driven animations

## 1. Tokens

```css
:root {
  --ease-out: cubic-bezier(.2, .7, .2, 1);
  --ease-out-expo: cubic-bezier(.16, 1, .3, 1);
  --ease-in-out: cubic-bezier(.65, 0, .35, 1);
  /* Spring-like overshoot with linear(): for small UI pieces, not for page sections. */
  --ease-spring: linear(0, .21 7%, .63 17%, 1.02 30%, 1.11 38%, 1.09 45%, 1.01 58%, .99 70%, 1);
  --dur-ui: 200ms;
  --dur-state: 400ms;
  --dur-reveal: 800ms;
}
```

## 2. Hero load sequence with masked words

Words rise out of a line mask on load. Screen readers get the sentence once from the `sr-only` copy.

```html
<html class="no-js">
<head><script>document.documentElement.classList.replace('no-js', 'js');</script></head>
...
<h1 data-split>Motion that answers the scroll</h1>
```

```css
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.js [data-split]:not(.is-split) { visibility: hidden; } /* no flash of unsplit text, and no-JS users still see it */
.word { display: inline-block; overflow: clip; vertical-align: top; padding-bottom: .1em; margin-bottom: -.1em; } /* padding keeps descenders */
.word__inner { display: inline-block; }
@media (prefers-reduced-motion: no-preference) {
  .word__inner { animation: rise .9s var(--ease-out-expo) both; animation-delay: calc(var(--i) * 70ms + 120ms); }
  .hero .lede, .hero .cta { animation: settle .8s var(--ease-out) both; animation-delay: .65s; }
}
@keyframes rise { from { translate: 0 110%; } }
@keyframes settle { from { opacity: 0; transform: translateY(1rem); } }
```

```js
for (const el of document.querySelectorAll('[data-split]')) {
  const text = el.textContent.trim().replace(/\s+/g, ' ');
  const sr = Object.assign(document.createElement('span'), { className: 'sr-only', textContent: text });
  const visual = document.createElement('span');
  visual.setAttribute('aria-hidden', 'true');
  text.split(' ').forEach((word, i) => {
    const outer = Object.assign(document.createElement('span'), { className: 'word' });
    const inner = Object.assign(document.createElement('span'), { className: 'word__inner', textContent: word });
    inner.style.setProperty('--i', i);
    outer.append(inner);
    visual.append(outer, ' ');
  });
  el.replaceChildren(sr, visual);
  el.classList.add('is-split');
}
```

Keep `[data-split]` for plain text headings. Links or inline markup inside the heading are flattened by this script.

## 3. Clip reveal on scroll

An image opens from the bottom edge as it enters, scrubbed by scroll. Stronger than a fade, and it reverses when you scroll back.

```css
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .reveal-clip { animation: unclip linear both; animation-timeline: view(); animation-range: entry 10% cover 40%; }
    .reveal-clip > img { animation: unzoom linear both; animation-timeline: view(); animation-range: entry 10% cover 40%; }
  }
}
@keyframes unclip { from { clip-path: inset(100% 0 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes unzoom { from { scale: 1.15; } }
```

Both animations use `view()` of their own element, and the image stays inside the frame, so the ranges line up. Give `clip-path` keyframes both ends: `none` does not interpolate with `inset()`, so a lone `from` keyframe snaps at the halfway point instead of animating.

## 4. Pinned horizontal section with fallbacks

```html
<section class="hscroll" style="--panels: 4" aria-labelledby="work-title">
  <div class="hscroll__stage">
    <h2 id="work-title">Selected work</h2>
    <ol class="hscroll__track">
      <li class="hscroll__panel"><article>... <a href="/work/one">View project</a></article></li>
      <!-- one li per panel, --panels matches the count -->
    </ol>
  </div>
</section>
```

```css
.hscroll { height: calc(var(--panels) * 100svh); view-timeline: --hscroll block; }
.hscroll__stage {
  position: sticky; top: 0; height: 100svh;
  overflow: clip;                 /* clip, not hidden: hidden would create a scroll container */
  container-type: inline-size;    /* 100cqi = stage width without the scrollbar */
  display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; /* minmax: the wide track must not widen the column */
}
.hscroll__track { display: flex; width: max-content; margin: 0; padding: 0; list-style: none; }
.hscroll__panel { width: 100cqi; }
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .hscroll__track { animation: hscroll linear both; animation-timeline: --hscroll; animation-range: contain 0% contain 100%; }
  }
}
@keyframes hscroll { to { translate: calc(-100% + 100cqi) 0; } }
@media (prefers-reduced-motion: reduce) {
  .hscroll { height: auto; }
  .hscroll__stage { position: static; height: auto; overflow: visible; }
  .hscroll__track { width: auto; overflow-x: auto; scroll-snap-type: x mandatory; }
  .hscroll__panel { flex: 0 0 85cqi; scroll-snap-align: start; }
}
```

`contain 0%` is the moment the section's top reaches the top of the viewport, `contain 100%` the moment its bottom reaches the bottom: exactly the time the stage is pinned.

```js
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const hs = document.querySelector('.hscroll');
const track = hs.querySelector('.hscroll__track');
const stage = hs.querySelector('.hscroll__stage');
const progress = () => {
  const total = hs.offsetHeight - innerHeight;
  return total > 0 ? Math.min(1, Math.max(0, -hs.getBoundingClientRect().top / total)) : 0;
};

// Fallback where scroll-driven animations are missing.
if (!CSS.supports('animation-timeline: view()')) {
  let queued = false;
  const update = () => {
    queued = false;
    if (reduce.matches) { track.style.translate = ''; return; }
    track.style.translate = `${-progress() * (track.scrollWidth - stage.clientWidth)}px 0`;
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  reduce.addEventListener('change', update);
  update();
}

// Keyboard: move the page to the panel that holds focus.
track.addEventListener('focusin', (e) => {
  if (reduce.matches) return; // the native swipe row scrolls itself
  const panels = [...track.children];
  const index = panels.findIndex((panel) => panel.contains(e.target));
  if (index < 0 || panels.length < 2) return;
  const total = hs.offsetHeight - innerHeight;
  scrollTo({ top: hs.getBoundingClientRect().top + scrollY + (index / (panels.length - 1)) * total, behavior: 'instant' });
});
```

## 5. Custom cursor

A ring that trails the pointer and inverts what it passes over. Fine pointers only. The native cursor stays.

```html
<div class="cursor" aria-hidden="true"></div> <!-- direct child of body -->
```

```css
.cursor {
  position: fixed; left: 0; top: 0; width: 44px; height: 44px; margin: -22px 0 0 -22px;
  border: 1.5px solid #fff; border-radius: 50%; mix-blend-mode: difference;
  pointer-events: none; z-index: 30; display: none; opacity: 0;
  translate: var(--x, -100px) var(--y, -100px); scale: var(--s, 1);
  transition: scale .25s var(--ease-out), opacity .2s;
}
@media (hover: hover) and (pointer: fine) { .cursor { display: block; } }
.cursor.is-active { opacity: 1; }
```

```js
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const cursor = document.querySelector('.cursor');
if (cursor && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let x = -100, y = -100, tx = x, ty = y, frame = 0;
  const tick = () => {
    const k = reduce.matches ? 1 : 0.22; // no lag under reduced motion
    x += (tx - x) * k;
    y += (ty - y) * k;
    cursor.style.setProperty('--x', `${x}px`);
    cursor.style.setProperty('--y', `${y}px`);
    frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.1 ? requestAnimationFrame(tick) : 0; // stop when still
  };
  addEventListener('pointermove', (e) => {
    tx = e.clientX; ty = e.clientY;
    cursor.classList.add('is-active');
    if (!frame) frame = requestAnimationFrame(tick);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => cursor.classList.remove('is-active'));
  document.addEventListener('pointerover', (e) => {
    cursor.style.setProperty('--s', e.target.closest('a, button, [data-cursor]') ? '1.8' : '1');
  });
}
```

Hiding the native cursor: only with a dot that follows 1:1, so the click point never lags. Add a `.cursor-dot` that gets the pointer position directly in the `pointermove` handler, keep the ring above as the trailing decoration, and scope `cursor: none` so text fields keep their caret.

```css
@media (hover: hover) and (pointer: fine) {
  .has-custom-cursor, .has-custom-cursor a, .has-custom-cursor button { cursor: none; }
  .has-custom-cursor :is(input, textarea, select, [contenteditable]) { cursor: auto; }
}
```

## 6. Magnetic button

```js
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  for (const el of document.querySelectorAll('[data-magnetic]')) {
    el.addEventListener('pointermove', (e) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const r = el.getBoundingClientRect();
      el.style.translate = `${(e.clientX - r.left - r.width / 2) * 0.3}px ${(e.clientY - r.top - r.height / 2) * 0.3}px`;
    });
    el.addEventListener('pointerleave', () => { el.style.translate = ''; });
  }
}
```

```css
[data-magnetic] { transition: translate .4s var(--ease-out); }
```

## 7. Marquee with pause control

```html
<section class="marquee" aria-label="Clients">
  <div class="marquee__viewport">
    <ul class="marquee__track">
      <li>Client one</li><li>Client two</li><li>Client three</li>
      <li aria-hidden="true">Client one</li><li aria-hidden="true">Client two</li><li aria-hidden="true">Client three</li>
    </ul>
  </div>
  <button class="marquee__toggle" type="button">Pause</button>
</section>
```

```css
.marquee { --gap: 3rem; display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 1rem; }
.marquee__viewport { width: 100%; overflow: clip; mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent); }
.marquee__track { display: flex; gap: var(--gap); width: max-content; margin: 0; padding: 0; list-style: none; animation: marquee 30s linear infinite; }
.marquee__track li { white-space: nowrap; }
.marquee:hover .marquee__track, .marquee:focus-within .marquee__track, .marquee[data-paused] .marquee__track { animation-play-state: paused; }
@keyframes marquee { to { translate: calc(-50% - var(--gap) / 2) 0; } }
@media (prefers-reduced-motion: reduce) {
  .marquee__track { animation: none; width: auto; flex-wrap: wrap; }
  .marquee__track [aria-hidden="true"], .marquee__toggle { display: none; }
}
```

```js
const marquee = document.querySelector('.marquee');
marquee.querySelector('.marquee__toggle').addEventListener('click', (e) => {
  const paused = marquee.toggleAttribute('data-paused');
  e.currentTarget.textContent = paused ? 'Play' : 'Pause';
});
```

## 8. Dialog entry and exit

```css
dialog { opacity: 0; scale: .96; transition: opacity .25s var(--ease-out), scale .25s var(--ease-out), overlay .25s allow-discrete, display .25s allow-discrete; }
dialog[open] { opacity: 1; scale: 1; }
@starting-style { dialog[open] { opacity: 0; scale: .96; } }
dialog::backdrop { background: rgb(0 0 0 / 0); transition: background-color .25s, overlay .25s allow-discrete, display .25s allow-discrete; }
dialog[open]::backdrop { background: rgb(0 0 0 / .4); }
@starting-style { dialog[open]::backdrop { background: rgb(0 0 0 / 0); } }
@media (prefers-reduced-motion: reduce) { dialog, dialog[open] { scale: none; } }
```

Open with `dialog.showModal()`, close with `dialog.close()` or Escape. Focus handling comes with the element.

## 9. Accordion height

Works everywhere: animate a one-row grid from `0fr` to `1fr`. `visibility` flips at the end of the collapse, so closed content leaves the tab order and the accessibility tree.

```html
<div class="acc">
  <h3><button class="acc__toggle" aria-expanded="false" aria-controls="acc-1">Question</button></h3>
  <div class="acc__panel" id="acc-1"><div>Answer</div></div>
</div>
```

```css
.acc__panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .3s var(--ease-out); }
.acc__panel > div { overflow: hidden; visibility: hidden; transition: visibility .3s; }
.acc:has(.acc__toggle[aria-expanded="true"]) .acc__panel { grid-template-rows: 1fr; }
.acc:has(.acc__toggle[aria-expanded="true"]) .acc__panel > div { visibility: visible; }
@media (prefers-reduced-motion: reduce) { .acc__panel, .acc__panel > div { transition: none; } }
```

```js
for (const button of document.querySelectorAll('.acc__toggle')) {
  button.addEventListener('click', () => button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true')));
}
```

## 10. View transitions

Same document, for layout changes, filters, tabs and single-page routes:

```js
function transition(update) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  return document.startViewTransition(update);
}
transition(() => { list.dataset.layout = 'list'; });
```

```css
.tile { view-transition-name: var(--vt); } /* every name unique on the page at that moment */
::view-transition-group(*) { animation-duration: .45s; animation-timing-function: var(--ease-in-out); }
```

Between pages of a multi-page site (same origin), in the CSS of both pages:

```css
@view-transition { navigation: auto; }
.site-header { view-transition-name: header; } /* stays put while the page content cross-fades */
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }
}
```

A name must be unique on each page. To morph a card on a list page into the hero of the next page, give the hero `view-transition-name: case-hero` and set the same name on the clicked card only, in a `pageswap` event listener.

## 11. GSAP

`npm i gsap`. GSAP and every plugin, SplitText and ScrollSmoother included, are free, also for commercial use. The terms are GreenSock's standard no-charge license at gsap.com/standard-license: read it before you put GSAP inside a visual site or animation builder.

Pinned horizontal section. GSAP's `pin` adds the scroll distance, so no CSS height on the section and no sticky stage.

```js
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
gsap.registerPlugin(ScrollTrigger);

const mm = gsap.matchMedia();
mm.add('(prefers-reduced-motion: no-preference)', () => {
  const section = document.querySelector('.hscroll');
  const stage = section.querySelector('.hscroll__stage');
  const track = section.querySelector('.hscroll__track');
  const distance = () => track.scrollWidth - stage.clientWidth;
  const slide = gsap.to(track, {
    x: () => -distance(),
    ease: 'none',
    scrollTrigger: { trigger: section, start: 'top top', end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
  });

  // Effects inside the moving track need containerAnimation, because the track moves sideways.
  for (const panel of track.querySelectorAll('.hscroll__panel')) {
    gsap.from(panel.querySelector('h3'), {
      yPercent: 60, opacity: 0, ease: 'power2.out',
      scrollTrigger: { trigger: panel, containerAnimation: slide, start: 'left 70%', end: 'left 30%', scrub: true },
    });
  }
});
document.fonts.ready.then(() => ScrollTrigger.refresh()); // late fonts change heights
```

```css
.hscroll__stage { height: 100svh; overflow: clip; container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); }
```

Keep the `prefers-reduced-motion: reduce` swipe-row rules from section 4: `matchMedia` only covers the motion case.

Masked word reveal with SplitText:

```js
import { SplitText } from 'gsap/SplitText';
gsap.registerPlugin(SplitText);
mm.add('(prefers-reduced-motion: no-preference)', () => {
  const split = SplitText.create('.hero h1', { type: 'words', mask: 'words' });
  gsap.from(split.words, { yPercent: 110, duration: 0.9, ease: 'expo.out', stagger: 0.07 });
  return () => split.revert();
});
```

Use `markers: true` in a ScrollTrigger while building, and remove it before shipping.

## 12. Lenis

`npm i lenis`. Inertia on top of native scroll. Skip it under reduced motion.

```js
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

let lenis = null;
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  lenis = new Lenis({ autoRaf: true, anchors: true });
}
```

With GSAP ScrollTrigger, drive Lenis from GSAP's ticker instead of `autoRaf`, so both read the same frame:

```js
const lenis = new Lenis();
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => { lenis.raf(time * 1000); });
gsap.ticker.lagSmoothing(0);
```

Put `data-lenis-prevent` on modals, menus and anything else that scrolls on its own. Use `lenis.scrollTo('#id')` for in-page links when `anchors` is off.

## 13. Debugging scroll-driven animations

- Nothing moves: an ancestor with `overflow: hidden` or `auto` became the scroller that `view()` and `scroll(nearest)` track, and it does not scroll. Use `overflow: clip`, or a named timeline on the real scroller.
- Animation jumps to the end: `animation-timeline` was declared before the `animation` shorthand, which reset it.
- Pinned track stops short or overshoots: check that `--panels` matches the number of panels and that every panel is `100cqi` wide.
- Wrong timing: open DevTools, Animations panel, and scrub the scroll while watching the keyframe progress. `animation-range` values can be tested live in the Styles pane.
- Works in Chromium, nothing in another browser: that is the fallback. Make sure the fallback is the finished state, not an empty or hidden element.
