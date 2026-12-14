# Brief 46: Node 26.15.0 and npm 11.21.3, in the image and locally

**Depends on:** Brief 45 (the security updates of 2026-12-12), which brings the `better-sqlite3` that runs on Node 26.

**Builder:** Sonnet: version numbers, and the checks that prove them.

**Before you start:** run `brief-board guide`.

## Context

Atrium runs on Node 24, which now gets security fixes only. This moves the image, the local setup and the types to Node 26.15.0, with the npm 11.21.3 that comes with it.

Node 26 has been the version with long-term support since 2026-10-28, and it gets fixes until April 2029. Node 24 gets security fixes only, until April 2028. 26.15.0 is the newest 26, a security release from 2026-12-07. It brings npm 11.21.3, so npm needs no step of its own.

## What changes

| What | Where | Now | To |
|---|---|---|---|
| The repo's Node | `.nvmrc` | 24.22.1 | 26.15.0 |
| The image's Node | `infrastructure/Dockerfile` | `node:24.22.1-bookworm-slim` | `node:26.15.0-trixie-slim` |
| `engines.node` | `package.json` | `>=24` | `>=26` |
| `engines.npm` | the root `package.json` | not set | `>=11.21.3` |
| `@types/node` | `apps/api/package.json`, `packages/typeset/package.json` | 24.19.1 | 26.6.12 |

"Now" is what runs on 2026-12-12. Brief 45 moves the image to 24.24.0 first, on Debian 13.

## What was tried

On 2026-12-12 a copy of this repo, with the lockfile Brief 45 will leave, ran on Node 26.15.0 in a Debian container. `npm ci`, the typecheck, the tests and the typecheck with `@types/node` 26.6.12 passed, and npm left the lockfile as it was.

The build needs `VITE_API_URL`. With an example address in it, the build passed.

Not tried: the lint, the image, and anything that needs a browser.

## Decisions

All settled. None is open.

- **npm 11.21.3, not 12.** It comes with Node 26. npm 12 comes with Node 27; before that, every image and machine would need an extra install step for it.
- **The exact version in `.nvmrc` and the image.** The two say the same number, so a check on the laptop and a run in the image use the same Node.
- **`engines` says `>=26`.** The repo is tested on 26 only, and npm then warns on an older Node.
- **If something here can't run on 26 and a small change doesn't fix it, stay on 24.24.0.** It has the same security fixes. Undo the version lines, say what failed in the outcome, and write a todo.

## What to do

1. `nvm install 26.15.0`. It installs beside the Node you have and doesn't change the default. Run every command below through `nvm exec 26.15.0`.
2. Set the versions in the table. Then `npm install --ignore-scripts`, and `npm ci`.
3. `git grep -nE "Node(\.js)? ?(>= ?)?2[0-5]|node:2[0-5]|24\.2[24]\.[01]" -- '*.md'`: change the lines that say what the repo needs or runs today (README, docs, wiki), and leave the dated ones.
4. Run `npm run check`, and the docs build in `apps/docs`.
5. Don't build the image: the controller does that after the hand-back.

## Files you OWN

- `.nvmrc`
- The `package.json` files in the table, and their `package-lock.json`
- `infrastructure/Dockerfile`
- The lines in README, `docs/` and `corpus/wiki/` that name the Node version, and `corpus/log.md`

## Files you must NOT touch

- The app's source, except where Node 26 or its types force a change. Name each one in the outcome.
- Every other dependency, the lint rules, the compiler's flags and any `.env`.

## Acceptance

- `nvm exec` with no number, at the root, uses 26.15.0.
- `npm ci` and the checks of the last step exit 0 on it, and the number of tests is the same as before.
- The controller's image build passes, the container answers its health check, and `node --version` in it says v26.15.0.
- The controller converts one EPUB to PDF in the new image.
- The outcome names the owner step: deploy `atrium`, once for this and Brief 45 together.
- `bash corpus/lint.sh` is clean.

## Outcome (2026-12-14)

Built in e553fd5 (house-style), 6d13043 (the versions) and 372e9b7 (the image back on Debian 12). No app source changed.

- **The versions in the table are in**, with one change to the image's line: it names `node:26.15.0-bookworm-slim`, not `trixie-slim`. Brief 45's comparison found that Debian 13's calibre 8.5 loses chapters turning a PDF into an EPUB, so by its rule the image stays on Debian 12; the official image publishes Node 26.15.0 for both.
- **House-style re-synced** to my-personal-skills' latest commit, `f2cfe42796055d0a8f4663f12a81fc42cad63b7e`. It is still 1.9.0; the library's later commit moved its own `@types/node` to 26.6.12, the same pin as here.
- **Locally.** `nvm install 26.15.0` put it beside the other Nodes. At the root, `nvm exec -- node --version` reads `.nvmrc` and prints v26.15.0 (without the `--`, nvm takes `node` for the version). `npm install --ignore-scripts` and `npm ci` passed on it, and the lockfile changed only in the engines and the two `@types/node` 26.6.12 copies under `apps/api` and `packages/typeset`.
- **The grep** changed `README.md`, `docs/getting-started.md` and D23 in `wiki/decisions.md`; the dated lines (done briefs, the log, `wiki/conversion.md`'s 2026-11-24 spike, `wiki/research-writing-assist.md`'s measurement) stay.
- **The image**, built by the controller from the official base plus a thin layer for the cloud session's proxy (apt over HTTPS, its CA), the Dockerfile unchanged: the health check passes, and in the container `node --version` is v26.15.0, npm 11.21.3, SQLite 3.54.1, calibre 6.13.0, uid 1000. Nuvele (Gutenberg 64597) converted from EPUB to PDF through the API: `ready` in about 8 seconds, 118 pages, every ă â î ș ț kept. The image is 1.82 GB on disk (1.79 GB before).

**Checks run:** `npm run check` passed on 26.15.0 with the same tests as before (typeset 647, API 216 with 2 skipped, web 18) and the same 298 warnings; `npm run docs` in `apps/docs` exited 0 with no broken link; `npm run build` in `apps/web` passed. The session's network needed `deb.debian.org` added for the image, and Docker Hub refused anonymous pulls (429) for a while before it allowed them. brief-board was not available in this session. **Owner steps:** deploy `atrium` once, for this and Brief 45 together: the image, the web app and the docs site.
