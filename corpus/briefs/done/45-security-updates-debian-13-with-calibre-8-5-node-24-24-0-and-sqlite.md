# Brief 45: Security updates: Debian 13 with calibre 8.5, Node 24.24.0 and SQLite

**Depends on:** Brief 44 (the focus rings): house-style 1.8.0's new check, which 1.9.0 includes, fails until they are fixed. Step 1 waits for my-personal-skills 70 (house-style 1.9.0); the other steps don't.

**Builder:** Opus: calibre jumps two major versions, and a worse conversion fails no test.

**Before you start:** run `brief-board guide`.

## Context

Atrium's image installs calibre from Debian 12, which left regular support on 2026-07-11, and calibre opens book files people upload. Its Node is two security releases old, and `npm audit` reports 52 findings, most in the docs site's build. This brief moves all three.

It comes from an audit of every dependency in the estate on 2026-12-12. A package moves for one of three reasons: a known fault, the end of its support, or a fix this repo needs. A newer version alone is not a reason.

## What reaches the running app

No npm finding is in the running API. They sit in the docs site, the lint tools and the service worker's build. Calibre (6.13 today, 8.5 on Debian 13) is the part that reads untrusted files.

## What changes

| Folder | `npm audit` today | After |
|---|---|---|
| root | 52 (2 critical, 22 high, 28 moderate) | 0 |

The After column was tested on a copy of each lockfile. On 2026-12-12 that lockfile also went through an install, the typecheck, the tests and a build in a container on Node 26.15.0; Brief 46 has the result. No lint, no image build and no run on Node 24 yet; that is this brief's job.

| Package | Now | To | Where | Why |
|---|---|---|---|---|
| `better-sqlite3` | 12.11.1 | 13.2.0 | `apps/api/package.json` | SQLite 3.54.1, prebuilt bindings (no install script needed), a fix for a start that can hang on a DNS lookup |
| `@types/better-sqlite3` | 7.6.13 | 9.6.0 | `apps/api/package.json` | goes with it |

Add to `overrides` in the root `package.json`, keeping the entries already there:

```json
{
  "sockjs": {
    "uuid": "^11.1.1",
    "websocket-driver": "^0.8.3"
  },
  "css-what": "^8.1.0",
  "typedoc": {
    "minimatch": "^11.0.12"
  },
  "workbox-build": {
    "glob": "^14.0.9"
  }
}
```

- `sockjs`: the docs' dev server (`websocket-driver`, **critical**, `uuid`)
- `css-what`: a crafted CSS selector overflows the parser, under the docs' build tools
- `typedoc`: a crafted pattern exhausts `minimatch`, under the API reference generator
- `workbox-build`: the same class of fault in `glob`, under the service worker's build

These follow inside the ranges the lockfile already allows: `body-parser` 1.20.9, `cross-spawn` 7.1.2, `follow-redirects` 1.16.3, `glob` 14.0.9, `http-proxy-middleware` 2.0.12, `image-size` 2.3.0, `joi` 17.13.9, `minimatch` 11.0.12, `serialize-javascript` 7.1.5, `terser` 5.51.4, `websocket-driver` 0.8.3, `ws` 7.5.15 and 8.23.2.

| Image | Now | To | Why |
|---|---|---|---|
| Node, in `infrastructure/Dockerfile`, `.nvmrc`, `docs/getting-started.md` | 24.22.1 | 24.24.0 | two security releases (2026-11-10 and 2026-12-07): faults in the HTTP parser, HTTP/2 and TLS that a request can reach |
| Debian, all three stages | 12 (`bookworm-slim`) | 13 (`trixie-slim`) | Debian 12 left regular support on 2026-07-11 |

## Decisions

All settled. None is open.

- **Debian 13 is its own commit**, so a worse conversion can be undone without losing the rest.
- **A worse conversion stops the move.** If calibre 8.5 loses text or chapters that 6.13 kept, leave the image on Debian 12 (its long-term support runs to 2028-06-30), file a todo with the book and the difference, and finish the other steps.
- **Node 26 comes next, in Brief 46.** 24.24.0 is the safe stop on the way, and the fallback. Built in one run, the two need one image build, after Brief 46.
- **If one new version breaks something a small change can't fix, leave that one at its old version**, finish the rest, and say so in the outcome and in a todo. Nothing here is worth a rewrite.
- **Never `npm audit fix --force`.** What it offers here are downgrades.

## What to do

1. House-style first, as its own commit: `npm run house-style:sync -- house-style-v1.9.0`, then `eslint` 10.17.0 and `typescript-eslint` 8.75.0 in the `package.json` beside it. Fix what the newer lint finds without lowering a rule.
2. Set the versions and the overrides above. Then `npm install --ignore-scripts`, and `npm update --ignore-scripts serialize-javascript postcss-selector-parser websocket-driver minimatch glob image-size uuid css-what`, because a plain install keeps the old copies the lockfile already holds. Then `npm audit fix --ignore-scripts`.
3. Install scripts: `npm install-scripts ls`, then `npm install-scripts deny better-sqlite3`. Version 13 ships its binding, so it needs no approval; delete an old `better-sqlite3@...: true` line from `allowScripts`. Then `npm ci`, which has to pass with `strict-allow-scripts=true`.
4. The image, as its own commit: the new Node and Debian in the files named above. Then `grep -rn '24\.22\.1\|bookworm' --include='*.md' docs corpus/wiki README.md`: change the lines that say what runs today, and leave the dated ones.
5. Run `npm run check` at the root, and the docs build in `apps/docs`.
6. Don't build the image: the controller does that after the hand-back.

## Files you OWN

- Every `package.json` named above, and `package-lock.json`
- `vendor/house-style/`, through the sync only
- `infrastructure/Dockerfile`, `.nvmrc`, `docs/getting-started.md`
- `corpus/wiki/status.md`, the pages that name a version, `corpus/log.md`

## Files you must NOT touch

- The app's source, except where a new version's types or lint force a change. Name each one in the outcome.
- The lint rules and the compiler's flags, and any `.env`

## Acceptance

- `npm audit` reports 0, and `npm ci` passes with install scripts still blocked.
- The checks of the last step all exit 0, and the docs build reports no broken link.
- Three books converted both ways in the old and the new image (EPUB to PDF, PDF to EPUB): a plain novel, one with pictures and one in Romanian. Same chapters, same text, pictures present, ă â î ș ț right.
- The built service worker installs, and a downloaded book opens offline.
- The controller's image build passes, its container answers its health check, and `node --version` in it says v24.24.0.
- The outcome names the owner step: deploy `atrium` and its docs.
- `bash corpus/lint.sh` is clean.

## Outcome (2026-12-14)

Built in 2a56e0e (house-style), 7894d2e (the dependencies and install scripts) and 5dec6ce (the image). No app source changed: the newer lint found nothing new, still 0 errors and the same 298 `no-non-null-assertion` warnings.

- **House-style 1.9.0, synced from its release commit.** my-personal-skills has no `house-style-v1.9.0` tag (its tags stop at 1.6.0), so the sync took the release commit, `918e804d33f500692e05f343bd3ebdfba64bc9a4`; `house-style:sync -- --check` says the copy matches. It reports one pin and leaves it: `apps/docs` keeps TypeScript 5.9.3, as D60 says.
- **One override left out: `typedoc`'s `minimatch`.** With minimatch 11 the docs build fails (`TypeError: mini.matchOne is not a function`): typedoc 0.28.20, the newest, calls `matchOne`, which minimatch 11 made private. typedoc keeps minimatch 10.2.6, and `npm audit` reports 2 moderate findings (52 before), both that one. They are not reachable (typedoc reads only our own entry points, while the docs build), so they are accepted with the reason in [the dependency audit](../../wiki/dependency-audit.md), and [a todo](../../todos/typedoc-keeps-minimatch-10.md) holds the way out. The other overrides and every version in the brief's lists are in, and `npm audit fix --force` was never run.
- **Install scripts.** `npm install-scripts deny better-sqlite3` replaced the `better-sqlite3@12.11.1` approval; `npm install-scripts ls` reports none unreviewed. `npm ci` passes with `strict-allow-scripts=true` on Node 24.22.1 (npm 11.19.1) and on 24.24.0 (npm 11.21.3), and better-sqlite3 loads SQLite 3.54.1 from its prebuilt binding with no script run.
- **The image commit** moves all three stages to `node:24.24.0-trixie-slim`, with `.nvmrc` and `docs/getting-started.md`. The grep found `24.22.1` only in `docs/getting-started.md`; `bookworm` is left in `wiki/conversion.md` (the dated 2026-11-24 tarball spike) and in D23 (dated).
- **The service worker**, built by `npm run build` (55 precache entries) and served by `vite preview`: a throwaway Playwright probe with service workers allowed saw it register at `/atrium/` and control the page after a reload. A book saved for offline reading then opened in the reader with the network cut and showed its first chapter's text.

**The controller's part, after Brief 46: Debian 13 fails the comparison, so the image stays on Debian 12** (372e9b7). The images were built side by side once the session's network allowed `deb.debian.org`, from the official Node bases plus a thin layer for the session's proxy (the Dockerfile unchanged), and both answered their health check. Three books went both ways as uid 1000 with the app's arguments: Pride and Prejudice (Gutenberg 1342), the Rackham Alice with 38 pictures (28885) and Caragiale's Nuvele in Romanian (64597). EPUB to PDF was the same in calibre 6.13 and 8.5: the same bookmarks, words, pictures and ă â î ș ț. PDF to EPUB kept every word, picture and letter, but 8.5 lost chapters that 6.13 kept: Pride and Prejudice's XXVII and XXVIII, and four of Nuvele's five story titles, which became "pag. 5" and so on. It did better on the Alice, chapters I to XII where 6.13 listed none, but the rule is about chapters lost. The todo [calibre 8.5 loses chapters turning a PDF into an EPUB](../../todos/blocked/calibre-8-5-loses-chapters-from-pdf.md) has the table, and [the dependency audit](../../wiki/dependency-audit.md) accepts `debian@12` until then. The image runs Node 26.15.0 on bookworm since Brief 46, so the `node --version` here reads v26.15.0, not v24.24.0.

**Checks run:** `npm run check` passed on Node 24.22.1 and 24.24.0 (typeset 647, API 216 with 2 skipped, web 18), and `npm run docs` in `apps/docs` exited 0 with no broken link (`onBrokenLinks: "throw"`). brief-board was not available in this session. **Owner steps:** deploy `atrium` (the image and the web app) and its docs site, once, with Brief 46.
