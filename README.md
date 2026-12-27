# docs.boardtape.org

The documentation of [Boardtape](https://github.com/Boardtape/boardtape), an open-source, self-hosted archiver for live performances. Published at <https://docs.boardtape.org>.

It is a static site: [Nimbus](https://nimbus-docs.com) on Astro, served by Cloudflare Workers Static Assets.

## Work on the docs

You need Node 24 (`.nvmrc`) and npm.

```bash
npm ci
npm run dev
```

Open <http://localhost:4321>. Search works only in a production build.

| Command | Does |
|---|---|
| `npm run build` | Builds `dist/`: pages, search index, `llms.txt`, a Markdown twin of each page, and the Content Security Policy |
| `npm run check` | Checks structure, writing rules, links, types and Diátaxis placement. Build first, because it reads the built pages. |
| `npm run lint` | Only the writing rules, links and Diátaxis placement |
| `npm run typecheck` | Checks the Astro components |
| `npm run check:drift` | Compares the facts on the reference pages with Boardtape's source. Needs [uv](https://docs.astral.sh/uv/) and the network. |
| `npm run preview:cf` | Serves `dist/` through Wrangler, with the real headers and 404 page |

CI runs the build and all checks on each pull request and on `main`.

[Renovate](https://docs.renovatebot.com/) proposes dependency updates each Monday, as `renovate.json` sets out: npm packages once a release is three days old, a refreshed `package-lock.json`, and the commits that the workflow's actions are pinned to. A new Node.js major in `.nvmrc` waits for approval on the Dependency Dashboard issue. It needs the **Renovate** app to have access to `Boardtape/docs.boardtape.org` on GitHub; without that, nothing is proposed.

`overrides` in `package.json` holds two workarounds. Remove each when it is no longer needed:

- `css-select`, `css-what` and `domutils`: patched versions, because `svgo` still asks for vulnerable ones. Remove them when `svgo` asks for `css-select` 7 and `css-what` 8.1 or later.
- `satori` for Nimbus: our version is newer than Nimbus says it supports, and without this `npm install` fails. Remove it when Nimbus accepts our version.

## How the docs are organised

The docs follow [Diátaxis](https://diataxis.fr/). There are two audiences, `users` and `developers`, and each has four quadrants. A page is in exactly one.

| Folder | Helps a reader who |
|---|---|
| `tutorials/` | is learning, and wants to be led |
| `how-to/` | has a goal, and wants the steps |
| `reference/` | needs a fact |
| `explanation/` | wants to understand why |

Pages are MDX files in `src/content/docs/`. [Write a docs page](src/content/docs/developers/how-to/write-a-docs-page.mdx) is the authoring guide. [CLAUDE.md](CLAUDE.md) has the full rules, for people and for coding agents.

## Keep the docs true to Boardtape

The docs describe what exists in [Boardtape/boardtape](https://github.com/Boardtape/boardtape), and its latest release.

- **A pull request there changes what a user or developer sees:** open one here too, and merge it when the change is released.
- **A release comes out:** read its changelog, set `release` in `drift.json`, and run `npm run check:drift`. It lists every page to update. Then compare the screenshots in `src/assets/screenshots/` with the new UI, and take again those that differ: no check does this.
- **The HTTP API changes:** run `npm run sync:openapi`, and commit `openapi/`. It exports `origin/main` of `../boardtape` to a temporary folder and generates the schema there. It needs [uv](https://docs.astral.sh/uv/), and leaves your checkout as it is.

### The drift check

`npm run check:drift` downloads the source of the release that `drift.json` names, reads the facts from the code, and fails if the docs differ. CI runs it on each pull request. `npm run check:drift -- main` compares with Boardtape's `main` branch instead, and only lists the differences: they are the work for the next release. CI shows that list in the summary of the job *Compare with Boardtape's main branch*.

| It compares | On |
|---|---|
| Settings, their defaults and environment variables | Configuration, and every page that names a `BOARDTAPE__` variable |
| Source and player settings: names, defaults, and which are required | Library, source and player settings |
| Commands, arguments and options | Command line |
| Error codes of jobs | Error codes |
| Compose variables and their example values | Compose variables |
| Design tokens: names, values in each theme, and contrast ratios | Design system |
| The version of Boardtape, and links to files in its repository | Every page |
| The HTTP API reference, and whether a newer release is out | Only with `main` |

It cannot tell whether a step still works, a label in the UI has changed, or an explanation is still right. On the design system page it reads the token and contrast tables only, not the components, their props or the *Used for* column. Follow the tutorials and the Home Assistant guides before each release.

`drift.json` also holds the exceptions: defaults and design tokens that a page gives in words, settings that are left out on purpose, and older releases that a page may name. Add one only when the page is right, and never to make the check pass.

## Deployment

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) deploys `main` to production, and each other branch to a preview URL that Cloudflare posts on the pull request. Previews are public.

One-time setup, in the Cloudflare dashboard:

1. On GitHub, give the **Cloudflare Workers and Pages** app access to `Boardtape/docs.boardtape.org`.
2. **Workers & Pages**, **Create application**, **GitHub**: choose `Boardtape/docs.boardtape.org`. If the Worker already exists, connect the repository in its **Settings**, **Build** instead. The Worker's name must be `docs-boardtape-org`, as in `wrangler.jsonc`.
3. Build command `npm run build`, deploy command `npx wrangler deploy`, preview command `npx wrangler preview`, production branch `main`. Then **Save and Deploy**. The build fetches the full Git history itself (`scripts/fetch-history.mjs`), for each page's "Updated" date.
4. In the Worker's **Settings**, **Build**, **Branch control**: turn on **Enable Preview Builds**.
5. In **Settings**, **Domains & Routes**, **Add**, **Custom Domain**: enter `docs.boardtape.org`. The `boardtape.org` zone must be in the same account, with no CNAME record for `docs`.

Cloudflare Web Analytics counts page views. Cloudflare adds its script to each page (automatic setup), and `scripts/write-csp.mjs` allows that script and no other from another origin. The privacy notice is on [boardtape.org](https://boardtape.org/privacy/).

### Beyond static

No Worker code runs. For a remote MCP server or content negotiation, `npx nimbus-docs add adapter-cloudflare` adds the Cloudflare adapter. Review the headers then, because `_headers` does not apply to responses that Worker code makes.

## Licence

- Code: [MIT](LICENSE).
- Documentation in `src/content/`: [CC BY 4.0](LICENSE-CONTENT). Code examples in it: MIT.
- `openapi/boardtape.json`: generated from Boardtape, [AGPL-3.0-or-later](https://github.com/Boardtape/boardtape/blob/main/LICENSE).
- Fonts: SIL Open Font License 1.1, see [OFL-ATTRIBUTION.txt](public/assets/fonts/OFL-ATTRIBUTION.txt).
- The Boardtape name and logo are not covered by these licences.
