---
name: ux-css-workflow
description: Start here for website and UI work with the UX/CSS skill pack. Maps each phase, from design direction and Figma to a build in code or Webflow, motion, visual QA and deploy, to the right skill, and defines when a page is done. Use when a task spans design and build, when it is unclear which UX/CSS skill applies, or when taking a page from a brief, a reference site or a Figma file to a shipped site.
---

# UX/CSS workflow

This pack is a set of focused skills. This one decides which to use, in what order, and when the work is done. Load the skill for the phase you are in. Do not load them all.

## Phases and skills

| Phase | Do | Skill |
| --- | --- | --- |
| 1. Direction | Pick an aesthetic, type, color, layout and one signature moment | `frontend-design` |
| 2. Design source | Read Figma frames, variables and motion | `figma-design-to-code`, `figma-implement-motion` (load `figma-use` before writing to Figma) |
| | Turn a screen recording into states | `video-interaction-mapper` |
| 3. Build in code | HTML, CSS, JS or a framework | `frontend-design`, then `css-motion` |
| | Self-contained React artifact | `web-artifacts-builder` |
| 3. Build in Webflow | Pages, elements, components, styles | `figma-to-webflow`, `designer-tools`, `flowkit-naming` |
| | Motion | `interactions`, rules from `css-motion` |
| | Scripts IX3 cannot do | `custom-code-management` |
| | React code components | `local-dev-setup`, `component-scaffold`, `convert-component`, `component-audit`, `code-component-command`, `devlink-command` |
| 4. Verify | Every breakpoint, overflow, errors, reduced motion | `visual-qa` |
| | Drive flows, scroll states, forms, screenshots | `playwright-cli` |
| | Scripted checks of a local app | `webapp-testing` |
| | Component tests, failed-run traces | `playwright-component-testing`, `playwright-trace` |
| | Webflow site checks | `accessibility-audit`, `site-audit`, `link-checker`, `asset-audit`, `review-comments` |
| 5. Ship | Static sites and frameworks | `netlify-deploy`, `vercel-deploy` |
| | Webflow | `pre-deploy-check`, `safe-publish`, `deploy-guide`, `troubleshoot-deploy`, `webflow-cli-troubleshooter` |

Where the skills come from: `ux-css` holds direction, motion, QA, testing and deploy. `ux-css-webflow` holds the Webflow skills and the Webflow MCP server. The Figma skills come from the official `figma` plugin, and `video-interaction-mapper` from `figma-video-mapper`. If a skill is missing, name the plugin that provides it and carry on with what is installed. Without Figma access, ask for exported frames or screenshots. Without the Webflow MCP server, write the IX3 steps and custom code for the user to apply.

## Calling a skill by name

- Claude Code namespaces plugin skills: `/ux-css:css-motion`, `/ux-css-webflow:interactions`, `/figma:figma-use`.
- Codex: mention it in the prompt, `$css-motion`.
- Every agent also picks skills on its own from their descriptions, so naming them is only needed to force one.

## Default order for a new page

1. Brief: audience, goal, the one signature moment, reference sites.
2. Direction with `frontend-design`. Write tokens as CSS custom properties: type scale, colors, spacing, radii, easing.
3. Layout and content at every breakpoint, with no motion. Run `visual-qa`.
4. Motion with `css-motion`. Write the motion spec table first, then build.
5. `visual-qa --reduced-motion` until clean. Check scroll states with `playwright-cli`. Tab through the page.
6. Deploy a preview, check it on a real phone, then go to production.

Existing site: start at step 4 or 5, run `visual-qa` first to see what is broken, and fix before adding anything.

## Definition of done

A page is done when all of this holds:

- No horizontal overflow from 375 to 1920 px.
- With reduced motion on, nothing moves on its own and all content is readable.
- Every interactive element is reachable by keyboard with a visible focus ring, including inside pinned and horizontal sections.
- Tap targets are at least 24x24 px, primary actions 44x44.
- No console errors, page errors or failed requests.
- Layout shift under 0.1. Images have alt text and dimensions.
- Checked on a real iPhone and Android phone.
- Webflow: published to staging with `safe-publish` before the live domain.

Report it with the `visual-qa` contact sheet (`qa-report/index.html`) and a short list of what was checked by hand.

## Handoffs between phases

- Direction to build: the tokens file, the breakpoints, and the signature moment in one sentence.
- Figma to code: frames map to components, variables to tokens, motion to the motion spec table in `css-motion`.
- Build to QA: the URLs, the breakpoints that matter, the flows to drive.
- QA to ship: a clean `visual-qa` run and the hand-check list.

## Reference sites

When the user points to a site they like, break down what makes it work: layout rhythm, type, the signature moment, how scroll and pointer drive motion. Write the motion as a spec and rebuild it with `css-motion`. Never copy a reference site's code, images, fonts, copy or brand. For a recording of a site or prototype, `video-interaction-mapper` extracts the states first.
