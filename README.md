# UX/CSS Skill Pack

Agent skills for building websites that look and move like premium studio work, and for proving they hold up before a client sees them. Design direction, scroll and pointer motion, responsive visual QA, Playwright testing, Webflow and Figma, in one pack for Claude Code, Codex and any agent that reads `SKILL.md` folders.

Curated from [anthropics/skills](https://github.com/anthropics/skills), [openai/skills](https://github.com/openai/skills), [microsoft/playwright](https://github.com/microsoft/playwright), [webflow/webflow-skills](https://github.com/webflow/webflow-skills) and [figma/mcp-server-guide](https://github.com/figma/mcp-server-guide), plus three skills written for this pack.

## What you get

| Plugin | For | Skills | Always-on cost |
| --- | --- | --- | --- |
| `ux-css` | Design direction, CSS motion, visual QA, Playwright testing, preview deploys | 11 | ~1.2k tokens |
| `ux-css-webflow` | Build, animate, audit and publish Webflow sites through the Webflow MCP server, plus code components | 21 | ~2.0k tokens |
| `figma` | Figma's official plugin: the Figma MCP server and Figma's skills, installed straight from Figma's repo | 18 | ~2.9k tokens |
| `figma-video-mapper` | Turns a screen recording into a Figma storyboard of interaction states | 1 | ~0.3k tokens |

Always-on cost is what the skill descriptions add to every session, measured with `claude plugin details`. A skill's full instructions load only when it is used. Install what you need.

The three original skills:

- `ux-css-workflow` routes the work: which skill to use for direction, Figma, build, motion, QA and deploy, and when a page counts as done.
- `css-motion` covers scroll-driven animations, pinned horizontal sections, parallax, masked text, custom cursors, magnetic buttons, marquees, view transitions, GSAP and Lenis. Every pattern is progressive and respects reduced motion. Its [demo page](plugins/ux-css/skills/css-motion/assets/motion-demo.html) runs every pattern and is tested in Chromium, and the GSAP and Lenis snippets were run against GSAP 3.15 and Lenis 1.3.
- `visual-qa` screenshots a page from 375 to 1920 px and reports horizontal overflow with the element that causes it, console errors, failed requests, missing alt text, small tap targets, layout shift and motion that ignores reduced motion. It writes an HTML contact sheet.

## Install

### Claude Code

```text
/plugin marketplace add SoulProjectsHQ/MySkillPackForUX-CSS
/plugin install ux-css@ux-css-skillpack
```

Add the rest when you need them:

```text
/plugin install ux-css-webflow@ux-css-skillpack
/plugin install figma@ux-css-skillpack
/plugin install figma-video-mapper@ux-css-skillpack
```

`ux-css-webflow` and `figma` connect to Webflow's and Figma's MCP servers and ask you to sign in on first use. If you already have Figma's or Webflow's own plugins, skip those here so the same skills do not load twice.

### Codex

Codex reads local plugins from `~/.agents/plugins/marketplace.json`, with each plugin folder in `~/plugins`. The installer puts them there and keeps any entries you already have:

```bash
git clone https://github.com/SoulProjectsHQ/MySkillPackForUX-CSS.git
cd MySkillPackForUX-CSS
node scripts/install.mjs --codex-plugins --plugin all
```

Restart Codex and install them from its plugin list. Prefer loose skills? `node scripts/install.mjs --agent codex` copies the skills to `~/.codex/skills` instead. For Figma, add `--with-figma` to a skills install and set up the Figma MCP server with [Figma's guide](https://github.com/figma/mcp-server-guide).

### Other agents, or without a clone

The installer copies skill folders into any skills directory. It runs straight from GitHub with Node 20 or newer:

```bash
npx github:SoulProjectsHQ/MySkillPackForUX-CSS --agent agents
```

| Option | Does |
| --- | --- |
| `--agent claude,codex,agents` | `~/.claude/skills`, `~/.codex/skills` (or `$CODEX_HOME/skills`), `~/.agents/skills` |
| `--project` | The same folders inside the current project instead of your home folder |
| `--dir <path>` | Any other skills folder, for tools like Cursor, OpenCode or Gemini CLI. Check your tool's docs for its folder |
| `--plugin ux-css,ux-css-webflow` or `all` | Which plugins' skills. Default `ux-css` |
| `--skill css-motion,visual-qa` | Only these skills |
| `--with-figma` | Also download Figma's skills from Figma's repo to your machine |
| `--link` | Symlink to your clone, so `git pull` updates the skills |
| `--list`, `--dry-run`, `--uninstall`, `--force` | Show, preview, remove what it installed, replace a folder it did not create |

It never overwrites a folder it did not create unless you pass `--force`, and `--uninstall` only removes its own.

### Requirements

- `visual-qa` and `webapp-testing` need Playwright in the project: `npm i -D playwright && npx playwright install chromium`.
- `playwright-cli` uses `npx playwright cli` (Playwright 1.59 or newer) or `npm install -g @playwright/cli@latest`.
- Webflow skills need the Webflow MCP server, `https://mcp.webflow.com/mcp`. The plugin sets it up. For loose skills in Claude Code: `claude mcp add --transport http webflow https://mcp.webflow.com/mcp`.
- Figma skills need the Figma MCP server, `https://mcp.figma.com/mcp`. The plugin sets it up. For loose skills in Claude Code: `claude mcp add --transport http figma https://mcp.figma.com/mcp`.

## Use it

Ask for the outcome. Agents pick skills from their descriptions. Prompts that hit the right ones:

- "Plan and build a landing page for a teamwear brand with a pinned horizontal work section." Uses `ux-css-workflow`, `frontend-design`, `css-motion`, `visual-qa`.
- "Check localhost:3000 on mobile, tablet and desktop, with reduced motion." Uses `visual-qa`.
- "This hero needs to feel premium, not fade-in-on-scroll." Uses `css-motion`.
- "Implement the motion from this Figma frame." Uses `figma-implement-motion`, `css-motion`.
- "Add a scroll scrub to the hero in Webflow and publish to staging." Uses `interactions`, `safe-publish`.

To force a skill: `/ux-css:css-motion` in Claude Code, `$css-motion` in Codex.

## Skills

<!-- skills:start -->

### `ux-css` (11 skills)

Design direction, premium CSS motion, responsive visual QA with Playwright, and preview deploys. No MCP server needed.

| Skill | From | What it does |
| --- | --- | --- |
| `ux-css-workflow` | this pack | Start here for website and UI work with the UX/CSS skill pack. |
| `css-motion` | this pack | Premium scroll and pointer motion for websites that ships without breaking anything. |
| `visual-qa` | this pack | Responsive visual QA for any web page with Playwright. |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) | Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. |
| `web-artifacts-builder` | [anthropics/skills](https://github.com/anthropics/skills) | Suite of tools for creating elaborate, multi-component claude.ai HTML artifacts using modern frontend web technologies (React, Tailwind CSS… |
| `webapp-testing` | [anthropics/skills](https://github.com/anthropics/skills) | Toolkit for interacting with and testing local web applications using Playwright. |
| `playwright-cli` | [microsoft/playwright](https://github.com/microsoft/playwright) | Automate browser interactions, test web pages and work with Playwright tests. |
| `playwright-trace` | [microsoft/playwright](https://github.com/microsoft/playwright) | Inspect Playwright trace files from the command line — list actions, view requests, console, errors, snapshots and screenshots. |
| `playwright-component-testing` | [microsoft/playwright](https://github.com/microsoft/playwright) | Set up component testing with Playwright using a story gallery — scaffold stories and a gallery dev page driven by the built-in mount fixtu… |
| `netlify-deploy` | [openai/skills](https://github.com/openai/skills) | Deploy web projects to Netlify using the Netlify CLI (`npx netlify`). |
| `vercel-deploy` | [openai/skills](https://github.com/openai/skills) | Deploy applications and websites to Vercel. |

### `ux-css-webflow` (21 skills)

Build, style, animate, audit and publish Webflow sites through the Webflow MCP server, plus React code components and DevLink.

| Skill | From | What it does |
| --- | --- | --- |
| `figma-to-webflow` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Build a Webflow page, section, component, or full site from a Figma design using the Figma MCP and the Webflow MCP (Designer Bridge + Data… |
| `designer-tools` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Build and manage pages, elements, components, and styles in Webflow Designer. |
| `flowkit-naming` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Apply Flowkit CSS naming system in Webflow. |
| `interactions` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Create, update, list, and delete Webflow IX3 interactions (GSAP animations) through Webflow MCP. |
| `custom-code-management` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Add, review, or remove inline custom scripts on a Webflow site (up to 10,000 chars). |
| `accessibility-audit` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Run comprehensive accessibility audit (WCAG 2.1) on Webflow pages - checks buttons, forms, links, focus states, headings, keyboard navigati… |
| `site-audit` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Comprehensive audit of a Webflow site including pages, CMS collections, health scoring, and actionable insights. |
| `asset-audit` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Analyze assets on a Webflow site for SEO optimization. |
| `link-checker` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Find and fix broken or insecure links across an entire site, including CMS content, to improve SEO and user experience. |
| `review-comments` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Review open comment threads on a Webflow site and triage each one. |
| `safe-publish` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Publish a Webflow site with a plan-confirm-publish workflow. |
| `local-dev-setup` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Initialize a new Webflow Code Components project from scratch. |
| `component-scaffold` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Generate new Webflow Code Component boilerplate with React component, definition file, and optional styling. |
| `convert-component` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Convert an existing React component into a Webflow Code Component. |
| `component-audit` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Audit Webflow Code Components for architecture decisions - prop exposure, state management, slot opportunities, and Shadow DOM compatibilit… |
| `pre-deploy-check` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Pre-deployment validation for Webflow Code Components. |
| `deploy-guide` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Step-by-step guide for deploying Webflow Code Components to a workspace. |
| `troubleshoot-deploy` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Debug deployment failures for Webflow Code Components. |
| `code-component-command` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Create and deploy reusable React components for Webflow Designer. |
| `devlink-command` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Export Webflow Designer components to React/Next.js code for external projects. |
| `webflow-cli-troubleshooter` | [webflow/webflow-skills](https://github.com/webflow/webflow-skills) | Diagnose and fix Webflow CLI issues including installation problems, authentication failures, build errors, and bundle problems. |

### `figma` (installed from figma/mcp-server-guide)

Figma's official plugin, installed straight from figma/mcp-server-guide: the Figma MCP server plus Figma's skills for design-to-code, motion, Code Connect and writing to the canvas.

The plugin brings the full upstream set. `--with-figma` installs the ones for UI work: `figma-use`, `figma-design-to-code`, `figma-implement-motion`, `figma-use-motion`, `figma-generate-design`, `figma-generate-library`, `figma-code-connect`, `figma-code-workflows`, `figma-create-new-file`, `figma-add-prototyping`, `figma-3d-transforms`.

### `figma-video-mapper` (installed from figma/mcp-server-guide)

Figma's video-interaction-mapper workflow skill, installed straight from figma/mcp-server-guide: turns a screen recording into an annotated Figma storyboard of interaction states. Needs the figma plugin, ffmpeg and Python with Pillow.

Skills: `video-interaction-mapper`.

### Left out on purpose

| From | Skills | Why |
| --- | --- | --- |
| openai/skills | playwright | Wrapper around the same playwright-cli; the original from microsoft/playwright is included instead. |
| openai/skills | playwright-interactive | Needs Codex's js_repl tool, so it does not work in Claude Code. |
| openai/skills | figma, figma-use, figma-implement-design and other figma-* | Older copies of Figma's skills under the Figma Developer Terms. Use the figma plugin entry instead. |
| openai/skills | imagegen, screenshot | imagegen depends on Codex's built-in image tool; screenshot is OS-level capture. Playwright covers web screenshots. |
| openai/skills | cloudflare-deploy, render-deploy | App and platform hosting, not preview links for UI work. |
| anthropics/skills | theme-factory, canvas-design, algorithmic-art, brand-guidelines | Preset themes, posters and generative art. Out of scope for UI and CSS work, and theme presets fight frontend-design's no-template rule. |
| anthropics/skills | skill-creator | Generic. Ships with Claude.ai and Codex already; use it to extend this pack. |
| microsoft/playwright | .claude/skills/* | Internal skills for developing Playwright itself. |
| webflow/webflow-skills | CMS skills (bulk-cms-update, cms-collection-setup, cms-best-practices, compress-cms-image) | Content operations, not UX or CSS. Install the official webflow-skills plugin if you need them. |
| webflow/webflow-skills | cloud-apps, webflow-cloud-command, designer-extension-command, waf-rules, site-activity, wfu-* | App hosting, Designer extension tooling, Enterprise-only and onboarding skills. |

<!-- skills:end -->

## Good to know

- Figma's skills are not copied into this repo. They are covered by the [Figma Developer Terms](https://www.figma.com/legal/developer-terms/), so the `figma` plugin entries and `--with-figma` install them straight from Figma's repo.
- openai/skills is deprecated upstream in favor of openai/plugins. `netlify-deploy` and `vercel-deploy` are pinned at its last commit.
- Without a logged-in Vercel CLI, `vercel-deploy` falls back to packing your project and uploading it to a public preview endpoint (`codex-deploy-skills.vercel.sh`) that returns a claim link. Run `vercel login` first for client work.
- Webflow skills keep their upstream names inside, like `webflow-mcp:interactions`. Claude Code lists them by folder, as `ux-css-webflow:interactions`.

## Maintaining the pack

Everything is driven by [`skillpack.json`](skillpack.json). Vendored skills are unmodified copies pinned to a commit in [`skillpack.lock.json`](skillpack.lock.json), each with an `UPSTREAM.md` and its license.

```bash
node scripts/sync.mjs --check   # which vendored skills changed upstream, changes nothing
node scripts/sync.mjs           # pull the latest upstream copies and regenerate the manifests
node scripts/validate.mjs       # structure, licenses, hashes, links, generated files
```

To add or drop a skill, edit `skillpack.json`, run sync, then validate. Do not edit vendored folders by hand: validate checks them against the lock. The original skills (`ux-css-workflow`, `css-motion`, `visual-qa`) are yours to change, and sync never touches them. CI runs the validator, an installer round trip and a visual-qa check of the motion demo on every push, and the upstream check every week.

```text
skillpack.json              what is in the pack, where it comes from, what was left out and why
skillpack.lock.json         pinned commits and content hashes
plugins/ux-css/             core plugin: .claude-plugin/, .codex-plugin/, skills/
plugins/ux-css-webflow/     Webflow plugin, with .mcp.json for the Webflow MCP server
.claude-plugin/             Claude Code marketplace (generated)
.agents/plugins/            Codex marketplace (generated)
scripts/                    sync, build, validate, install
```

## License

The original skills and scripts are MIT, see [LICENSE](LICENSE). Vendored skills keep their upstream licenses (Apache-2.0 or MIT), listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and included in each skill folder.
