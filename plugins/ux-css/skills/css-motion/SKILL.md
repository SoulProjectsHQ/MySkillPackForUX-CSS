---
name: css-motion
description: Premium scroll and pointer motion for websites that ships without breaking anything. Scroll-driven animations (scroll() and view() timelines), pinned horizontal scroll sections, parallax, masked text reveals, custom cursors, magnetic buttons, marquees, view transitions and popover entry and exit, plus GSAP ScrollTrigger and Lenis when CSS is not enough. Every pattern is progressive, respects prefers-reduced-motion and stays keyboard accessible. Use when building or reviewing motion, scroll effects or interaction polish, when a page should feel premium instead of fade-in-on-scroll, or when a reference site's motion needs to be rebuilt.
---

# CSS motion

Motion that feels expensive is tied to input: scroll position, pointer, state. It has one signature moment per page, a few strong supporting effects, and nothing that blocks reading. This skill gives the rules, a technique picker, tested snippets and the traps that break real sites.

Working reference: `assets/motion-demo.html`. Open it in a browser and copy from it. Every pattern in it is tested in Chromium: scroll mapping, pinning, keyboard focus inside the pinned section, reduced motion, and no horizontal overflow from 375 to 1440 px. Long-form code, GSAP and Lenis: `references/patterns.md`.

## Rules

1. Write the finished, readable state first. Add motion on top inside `@supports` and `@media (prefers-reduced-motion: no-preference)`. No support or reduced motion means the finished state, not a broken one.
2. Bind motion to input. Scroll-linked and pointer-linked effects feel premium. Autoplaying loops feel like ads.
3. One signature moment per page (a pinned story, a hero sequence). Everything else supports it and stays quick.
4. Animate `transform` and `opacity`. Use the individual properties `translate`, `scale` and `rotate` so effects compose. `clip-path` and `filter` are fine on small elements. Never animate `top`, `left`, `width`, `height` or `box-shadow` on scroll.
5. Fades alone read as a template. Combine a mask or clip reveal, a small translate or scale, a stagger and a strong ease, and scrub it with scroll where it makes sense.
6. Reduced motion means no movement, not slower movement. Pinned sections become native swipe rows, marquees become static lists, reveals show their final state. Opacity and color changes that carry meaning can stay.
7. Keyboard users must reach everything. Content inside pinned or horizontal sections has to scroll into view on focus. Focus styles stay visible.
8. Anything that moves for more than 5 seconds on its own needs a visible pause control (WCAG 2.2.2). Hover-to-pause does not count for touch or keyboard.
9. Never hide content waiting for JavaScript unless a `.js` class gates the hiding.
10. Timing: 150 to 250 ms for UI feedback, 300 to 500 ms for state and page transitions, 600 to 900 ms for reveals. Exits run faster than entries. Custom easing tokens, never the default `ease`.

## Pick the technique

| Effect | Build with | Fallback |
| --- | --- | --- |
| Reading progress | `animation-timeline: scroll()` | Hidden |
| Reveal on enter | `animation-timeline: view()` + `animation-range: entry` | Final state |
| Parallax media | `view()` timeline on a clipping frame, move the child | Static |
| Pinned horizontal story | Sticky stage + named `view-timeline` + `contain` range | JS fallback, then a native scroll-snap row for reduced motion |
| Scrubbed video or frame sequence | GSAP ScrollTrigger `scrub` | Poster image |
| Multi-step pinned timeline | GSAP ScrollTrigger + `gsap.matchMedia()` | Static sections |
| Inertia smooth scroll | Lenis, only if the brief asks | Native scroll |
| Hero load sequence | CSS keyframes with staggered delays | Final state |
| Masked text reveal | Split into words, sr-only copy, CSS or GSAP SplitText | Plain text |
| Custom cursor | Fixed element, `mix-blend-mode`, rAF lerp, fine pointers only | Native cursor |
| Magnetic button | `pointermove` translate within the button | None |
| Marquee | Duplicated track, pause button | Static list |
| Page and route transitions | View Transitions API | Instant swap |
| Dialog, popover, menu entry and exit | `@starting-style` + `transition-behavior: allow-discrete` | Instant |
| Accordion height | `grid-template-rows: 0fr` to `1fr` | Instant |

Support moves fast, so check caniuse.com before you ship. Safe everywhere current: transitions, individual transforms, `@starting-style`, popover, `overflow: clip`, container units, `linear()` easing, same-document view transitions. Needs the fallback: scroll-driven animations (Chromium and Safari 26+, check Firefox), cross-document view transitions (Chromium and Safari, check Firefox), `interpolate-size` (Chromium, check the rest).

## Core patterns

Tokens used below:

```css
:root {
  --ease-out: cubic-bezier(.2, .7, .2, 1);
  --ease-out-expo: cubic-bezier(.16, 1, .3, 1);
  --ease-in-out: cubic-bezier(.65, 0, .35, 1);
}
```

**Scroll progress bar.** Declare `animation-timeline` after the `animation` shorthand, because the shorthand resets it.

```css
.progress { position: fixed; inset: 0 0 auto; height: 3px; transform-origin: 0 50%; scale: 0 1; }
@supports (animation-timeline: scroll()) {
  .progress { animation: grow-x linear both; animation-timeline: scroll(root block); }
}
@keyframes grow-x { to { scale: 1 1; } }
```

**Reveal on enter.** Small distance, strong ease, finished state outside the media query.

```css
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .card { animation: arrive linear both; animation-timeline: view(); animation-range: entry 0% entry 90%; }
  }
}
@keyframes arrive { from { opacity: 0; translate: 0 2.5rem; } }
```

**Parallax.** The timeline sits on the frame, which never moves. The oversized child moves inside it. `inset` percentages use the frame's height, so the image always covers it.

```css
.media { position: relative; overflow: clip; aspect-ratio: 16 / 9; view-timeline: --media block; }
.media__img { position: absolute; inset: -10% 0; object-fit: cover; }
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .media__img { animation: drift linear both; animation-timeline: --media; animation-range: cover; }
  }
}
@keyframes drift { from { translate: 0 -8%; } to { translate: 0 8%; } }
```

**Pinned horizontal section.** The section height sets how far you scroll per panel. The stage sticks, the track slides. `100cqi` is the stage width without the scrollbar.

```html
<section class="hscroll" style="--panels: 4">
  <div class="hscroll__stage">
    <ol class="hscroll__track"><li class="hscroll__panel">...</li></ol>
  </div>
</section>
```

```css
.hscroll { height: calc(var(--panels) * 100svh); view-timeline: --hscroll block; }
.hscroll__stage { position: sticky; top: 0; height: 100svh; overflow: clip; container-type: inline-size; display: grid; grid-template-columns: minmax(0, 1fr); }
.hscroll__track { display: flex; width: max-content; }
.hscroll__panel { width: 100cqi; }
@supports (animation-timeline: view()) {
  @media (prefers-reduced-motion: no-preference) {
    .hscroll__track { animation: slide linear both; animation-timeline: --hscroll; animation-range: contain 0% contain 100%; }
  }
}
@keyframes slide { to { translate: calc(-100% + 100cqi) 0; } }
@media (prefers-reduced-motion: reduce) {
  .hscroll { height: auto; }
  .hscroll__stage { position: static; height: auto; overflow: visible; }
  .hscroll__track { width: auto; overflow-x: auto; scroll-snap-type: x mandatory; }
  .hscroll__panel { flex: 0 0 85cqi; scroll-snap-align: start; }
}
```

It also needs two small scripts, both in the demo and in `references/patterns.md`: a scroll-listener fallback where `CSS.supports('animation-timeline: view()')` is false, and a `focusin` handler that scrolls the page to the panel holding focus.

**Popover or dialog entry and exit.**

```css
.pop { opacity: 0; translate: 0 .75rem; transition: opacity .25s var(--ease-out), translate .25s var(--ease-out), overlay .25s allow-discrete, display .25s allow-discrete; }
.pop:popover-open { opacity: 1; translate: 0 0; }
@starting-style { .pop:popover-open { opacity: 0; translate: 0 .75rem; } }
```

For `<dialog>`, use `[open]` instead of `:popover-open`.

**View transitions.** Same document: wrap the DOM change, give moving elements unique names.

```js
const update = () => { list.dataset.layout = list.dataset.layout === 'grid' ? 'list' : 'grid'; };
if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) update();
else document.startViewTransition(update);
```

```css
.tile { view-transition-name: var(--vt); } /* unique per element, e.g. style="--vt: tile-3" */
::view-transition-group(*) { animation-duration: .45s; animation-timing-function: var(--ease-in-out); }
```

Between pages of a multi-page site, add this to both pages. Same origin only.

```css
@view-transition { navigation: auto; }
@media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; } }
```

## Pointer and text effects

Full code in `references/patterns.md`. The rules that matter:

- **Custom cursor.** Only for `(hover: hover) and (pointer: fine)`. `position: fixed`, `pointer-events: none`, move it with `translate` from CSS variables in a rAF loop that stops when the cursor is still. Keep the native cursor visible. If you hide it, the element that replaces it must follow 1:1, and only a decorative follower may lag. For an invert effect, put `mix-blend-mode: difference` on the cursor element itself and keep it out of any parent that creates a stacking context, or it only blends with that parent.
- **Magnetic button.** Translate by about 0.3 of the pointer offset from the center, reset on `pointerleave`, fine pointers only. If the button also has a load animation, give that animation `transform` and the magnetic effect `translate`, so they do not fight over one property.
- **Masked text reveal.** Keep one readable copy for screen readers (`sr-only`) and mark the split words `aria-hidden`. Wrap each word in a clipping span and rise the inner span from `translate: 0 110%`. Split by words, not lines, unless you re-split on resize. GSAP SplitText (free since GSAP 3.13) does masks and responsive re-splitting.
- **Marquee.** Duplicate the items, mark the copies `aria-hidden`, animate the track to `translate: calc(-50% - var(--gap) / 2)`. Pause on hover and focus, add a visible pause button, stop it under reduced motion.

## When CSS is not enough

Use GSAP for multi-step pinned timelines, scrubbed video, physics-like easing or effects inside a horizontal track. GSAP and all its plugins (ScrollTrigger, SplitText and the rest) are free. Wrap everything in `gsap.matchMedia()` so it reverts when the user turns on reduced motion:

```js
gsap.registerPlugin(ScrollTrigger);
const mm = gsap.matchMedia();
mm.add('(prefers-reduced-motion: no-preference)', () => {
  const track = document.querySelector('.hscroll__track');
  const distance = () => track.scrollWidth - document.documentElement.clientWidth;
  gsap.to(track, {
    x: () => -distance(), ease: 'none',
    scrollTrigger: { trigger: '.hscroll', start: 'top top', end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
  });
});
```

With GSAP pinning, drop the CSS section height and sticky stage: `pin` adds the scroll distance itself.

Lenis adds inertia while keeping native scroll, so sticky, scroll timelines, anchors and find-in-page keep working. Add it only when the brief asks for that feel, never on long reading pages, and skip it under reduced motion. Avoid libraries that move the whole page with a transform: they break all of the above. Setup, GSAP sync and `data-lenis-prevent` are in `references/patterns.md`.

## Traps that break real sites

Each of these was hit while building the demo or is common in production:

- A `max-content` track inside a grid or flex parent widens the parent's auto column, even when its own wrapper has `overflow: clip`. The page then scrolls sideways. Fix: `grid-template-columns: minmax(0, 1fr)` on the grid, or `min-width: 0` on the wrapper.
- `width: 100vw` includes the scrollbar and overflows. Use `100%`, or `100cqi` inside a container.
- `overflow: hidden` or `overflow-x: hidden` on an ancestor turns it into a scroll container and breaks `position: sticky`. Use `overflow: clip`.
- Percentage `margin-top` and `margin-bottom` resolve against the parent's width, not its height. For oversized media use `position: absolute; inset: -10% 0`.
- `html { scroll-behavior: smooth }` also smooths `scrollTo()` and anchor jumps, including for users who asked for reduced motion. Gate it with `prefers-reduced-motion: no-preference`, and pass `behavior: 'instant'` to programmatic jumps that must land exactly.
- Two sources animating one property (a CSS animation and a JS hover both on `translate`) fight. Split them across `transform` and `translate`.
- The `animation` shorthand after `animation-timeline` resets the timeline to the document. Order matters.
- A keyframe that animates to or from `none` cannot interpolate with a shape or a list. `clip-path: inset(100% 0 0 0)` with no `to` keyframe snaps halfway instead of opening. Write both ends.
- `background-attachment: fixed` parallax repaints on every scroll and does not work on iOS. Use the frame pattern above.
- Long reveal staggers make the page feel slow. Cap a stagger at about 5 items or 400 ms total.

## Webflow

In Webflow, build motion with IX3 through the `interactions` skill from the `ux-css-webflow` plugin. IX3 runs on GSAP and covers load, hover, click, scroll, scrub and parallax, with reduced-motion and breakpoint playback rules. Apply the same rules as above. Drop to custom code only for what IX3 cannot do, such as view transitions or a blended cursor: scripts go in with `custom-code-management` (inline scripts up to 10,000 characters), CSS goes in the site or page head code or an Embed. Name classes with `flowkit-naming` and publish to staging first with `safe-publish`.

## From a reference site, Figma or a recording

Break each effect down before building, and write it as a motion spec:

| Element | Trigger | Property | From to | Duration or range | Easing | Reduced motion |
| --- | --- | --- | --- | --- | --- | --- |
| Work track | Scroll, pinned | translate x | 0 to -300cqi | contain 0% to 100% | linear | Swipe row |
| Hero words | Load | translate y | 110% to 0 | 900 ms, 70 ms stagger | expo out | Static |

Rebuild the behavior with the patterns here. Never copy a reference site's code, assets, fonts or brand. If the motion is specced in Figma, use `figma-implement-motion` from the official Figma plugin. For a screen recording, `video-interaction-mapper` maps its states into Figma first.

## Verify

1. Run the `visual-qa` skill with `--reduced-motion`. It catches overflow, broken layouts per breakpoint and animations that ignore the setting.
2. Full-page screenshots flatten pinned and scroll-linked sections. Use the `playwright-cli` skill to scroll to exact positions and screenshot each state.
3. Tab through every pinned and horizontal section. Each focused element must be on screen with a visible focus ring.
4. Turn on reduced motion in the OS and reload. Nothing moves on its own and everything is readable.
5. Record a Performance profile in Chrome DevTools with 4x CPU throttling while scrolling. No long tasks, no layout thrash.
6. Check a real phone for touch scrolling, toolbars and `svh` sizing before launch.
