# docs.boardtape.org

The user and developer documentation of [Boardtape](https://github.com/Boardtape/boardtape), at <https://docs.boardtape.org>. A static [Nimbus](https://nimbus-docs.com) site (Astro, MDX, Tailwind) on Cloudflare Workers Static Assets. Node 24, npm.

## Diátaxis: the rule for every page

Each page serves one audience and is in **exactly one** quadrant:

| Quadrant | Reader | Definition | Never contains |
|---|---|---|---|
| `tutorial` | learning, led by us | A lesson: one path, exact commands, what the reader sees after each step, a sure result. | choices, tabs, option tables, long explanations |
| `how-to` | working, has a goal | The steps to one goal, for a competent reader. The title starts with a verb. | teaching, background, full option lists |
| `reference` | working, needs a fact | A dry, complete description that follows the structure of the thing: types, defaults, limits. | steps, advice, reasons |
| `explanation` | studying, asks why | Reasons, alternatives, consequences. Makes sense away from the keyboard. | steps, commands, option tables |

`landing` is only for `index.mdx` pages, which route readers and teach nothing.

Prohibited:

- A page that blends quadrants, such as a "guide" that explains, instructs and lists options. Split it and cross-link.
- "Overview", "Introduction" or "FAQ" pages. Put each part in its quadrant.
- A how-to guide that repeats a reference table. Link to the row's section.
- One page for both audiences. `users/` is for people who run Boardtape, `developers/` for people who change it or build on it.

**Before each commit that touches a page, answer for that page:**

1. What is the reader doing: learning, working towards a goal, looking up a fact, or asking why?
2. Do the folder and `diataxis` say the same?
3. Does any paragraph belong to another quadrant? Move it, and link.

`scripts/check-diataxis.mjs` checks folders and frontmatter only. The questions are yours. The authoring guide for readers is `src/content/docs/developers/how-to/write-a-docs-page.mdx`; keep it in step with this section.

## Directory and routing map

| Path | Served at / purpose |
|---|---|
| `src/content/docs/index.mdx` | `/` |
| `src/content/docs/users/<quadrant>/<page>.mdx` | `/users/<quadrant>/<page>/` |
| `src/content/docs/developers/<quadrant>/<page>.mdx` | `/developers/<quadrant>/<page>/` |
| `openapi/boardtape.json` + `src/pages/developers/reference/api/[...slug].astro` | `/developers/reference/api/…`, generated. Never edit the JSON by hand. |
| `src/pages/` | The catch-all docs route, 404, social images, `llms.txt`, `.md` twins |
| `src/components/`, `src/layouts/` | Nimbus's components, owned by this repo. `src/components.ts` lists those that MDX can use without an import. |
| `src/styles/globals.css` | Design tokens (`--nb-*`). `prose.css` styles page content. |
| `src/content.config.ts` | Frontmatter schema |
| `astro.config.ts` | Site, sidebar, lint rules, API reference |
| `public/_headers`, `scripts/write-csp.mjs` | Response headers. The build adds the CSP with script hashes. |
| `wrangler.jsonc` | Worker `docs-boardtape-org`, serves `dist/` |

`<quadrant>` is `tutorials`, `how-to`, `reference` or `explanation`, with no subfolders. The sidebar is generated from the folders, except the how-to guides: their groups and order are the `##` sections of each `how-to/index.mdx`, not `sidebar.order`. A new page also needs a link in its folder's `index.mdx`.

Frontmatter:

```yaml
title: Back up and restore          # required; no H1 in the body
description: One sentence.          # required
diataxis: how-to                    # required; matches the folder
sidebar:
  order: 12                         # position in the folder
status: wip                         # stubs only; see below
```

Internal links are absolute and end in a slash: `/users/how-to/upgrade/`.

## Source of truth

- Describe only what exists in [Boardtape/boardtape](https://github.com/Boardtape/boardtape). Never invent a feature, flag, variable, endpoint, UI label or error code.
- Read `origin/main` (`git -C ../boardtape fetch`, then `git show origin/main:<path>`), not a local checkout, which may be old. The sibling repositories `../boardtape`, `../home-assistant-app` and `../boardtape.org` are **read-only** from here.
- Where to look: `docs/troubleshooting.md` (error codes), `docs/database.md`, `SECURITY.md`, `CONTRIBUTING.md`, `deploy/compose/` (the Compose install), `packages/server/src/boardtape/config/` (settings), `packages/server/src/boardtape/builtin/` (sources and players), `cli/`, `db/models.py`, `packages/sdk`, `CHANGELOG.md`. The code wins over prose.
- Run each command and tutorial that you write or change.
- User pages describe the latest release. When a release comes out, read its changelog, set `release` in `drift.json`, run `npm run check:drift` and update what it lists.
- `npm run check:drift` compares the reference pages with the release's code. Fix the page, not `drift.json`: an exception there is only for a page that is right. README.md says what the check cannot see.
- Refresh the API reference with `npm run sync:openapi`, and commit both files in `openapi/`.
- Planned or unsupported features get a stub, never a description as if they ship: `status: wip`, a `WIP` sidebar badge, and `<WorkInProgress>` at the top. The roadmap is in `../boardtape/docs/roadmap.md`.

## Writing

Plain American English, short sentences, no emojis (Boardtape's ADR-0033). Pages written before 2026-12-31 are still British until the site's sweep; a change does not have to convert the text around it. Names that programs read keep their spelling, such as the job state `cancelled`. **Boardtape** is one word and never plural. Say "Home Assistant app", not add-on. Use Boardtape's own terms: performance, recording, tracklist, library, source, player. Examples use invented names, never real artists, titles, video ids or secrets.

## Design and assets

- The design system is `DESIGN.md` in Boardtape/boardtape. Change colours only through the `--nb-*` tokens in `globals.css`, for light and `[data-mode="dark"]` together. Text needs 4.5:1 on its background.
- Square corners, no shadows, no gradients. Cobalt marks only what acts and where the reader is. Colour never carries meaning without a word.
- Fonts are self-hosted: Overused Grotesk and Commit Mono in `public/assets/fonts/`, with their OFL notice. No font, script, style or image from another origin: the CSP blocks it. The one exception is the Cloudflare Web Analytics script, which Cloudflare adds.
- Fonts are cached as immutable. A changed font gets a new file name.
- Logos in `public/assets/brand/` are copies from boardtape.org. Do not redraw or recolour them.
- Avoid new inline scripts: each adds a hash to a header line that is limited to 2,000 characters.
- Stay static. No SSR route or Worker code without a decision to add the Cloudflare adapter.

## Commands

```bash
npm ci
npm run dev          # http://localhost:4321, no CSP and no search index
npm run build        # production build in dist/, with search, llms.txt, .md twins and CSP
npm run check        # Nimbus environment, structure, lint, links and types, then Diátaxis
npm run typecheck    # Astro components
npm run check:drift  # reference pages against Boardtape's release; needs uv and the network
npm run preview:cf   # dist/ through Wrangler, with the real headers and 404s
```

Before a pull request, `npm run build && npm run check && npm run typecheck && npm run check:drift` must pass. Build first: the link checker reads the built pages. After a change to layout, styles, scripts or headers, also open `npm run preview:cf` in light and dark mode, try the search, and look for CSP errors in the console. Fix a failing check at its cause; do not turn a rule off.
