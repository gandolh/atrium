---
summary: Where Atrium stands on its dependency audit (2026-12-14). What briefs 45 and 46 moved and why (better-sqlite3 13.2.0, the overrides, Node 26.15.0 with npm 11.21.3), the two findings accepted with their audit-accepted markers (minimatch 10.2.6 under typedoc, docs build only; Debian 12 in the image, because calibre 8.5 loses chapters), and how the image and calibre were checked. Read before running npm audit, moving a dependency for security, or changing the image's Debian.
updated: 2026-12-14
---

# The dependency audit

The audit of every dependency in the estate on 2026-12-12 found, in Atrium's root lockfile, 52 npm findings
(2 critical, 22 high, 28 moderate), none of them in the running API. It also found Debian 12 in the image past its
regular support (2026-07-11) and Node two security releases behind. [Brief 45](../briefs/done/45-security-updates-debian-13-with-calibre-8-5-node-24-24-0-and-sqlite.md)
and [brief 46](../briefs/done/46-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md) moved them on 2026-12-14.
A package moves for a known fault, the end of its support, or a fix the repo needs; a newer version alone is not a
reason. The older triage on reachability is D43 in [decisions.md](decisions.md).

## What moved

- **`better-sqlite3` 13.2.0** (SQLite 3.54.1), `@types/better-sqlite3` 9.6.0. It ships its binding in `prebuilds/`, so
  its install script is denied in `allowScripts` and `npm ci` passes with `strict-allow-scripts=true`.
- **Overrides** in the root `package.json`, beside the older ones: `websocket-driver` 0.8.3 and `uuid` 11.1.1 under
  `sockjs` (the docs' dev server), `css-what` 8.1.0 (the docs' build tools), `glob` 14.0.9 under `workbox-build`
  (the service worker's build).
- **Node 26.15.0** with npm 11.21.3, in `.nvmrc` and the image (`node:26.15.0-bookworm-slim`), D23.
- `npm audit`: 52 findings before, 2 moderate after, both the minimatch one below.

## Accepted: minimatch under typedoc

<!-- audit-accepted: minimatch@10.2.6 2026-12-14 -->

`typedoc` 0.28.20, the newest, asks for `minimatch` ^10.2.5 and calls its `matchOne`, which minimatch 11 made
private. The override to minimatch 11 that brief 45 planned broke the docs build (`mini.matchOne is not a
function`), and no 10.x release carries the fixes for GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 (7.0.0 to 11.0.7).
npm's own offer is `typedoc` 0.23.25, a downgrade. It stays because nothing can reach it: typedoc runs only while
the docs site builds, and matches only the patterns in our own typedoc settings. No user input reaches it, and the
running API and web app never load it. Re-open when a typedoc release accepts minimatch 11
([the todo](../todos/typedoc-keeps-minimatch-10.md)).

## Accepted: Debian 12 in the image

<!-- audit-accepted: debian@12 2026-12-14 -->

Debian 12 left regular support on 2026-07-11, and its long-term support runs to 2028-06-30. Debian 13 brings calibre
8.5 in place of 6.13, and 8.5 loses chapters when it turns a PDF into an EPUB: two of Pride and Prejudice's, and four
of the five story titles in Caragiale's Nuvele. Brief 45 settled that a worse conversion keeps the image on Debian 12,
so it does. The books and the difference are in [the todo](../todos/blocked/calibre-8-5-loses-chapters-from-pdf.md).

## How the image was checked (2026-12-14)

Both images were built side by side from the committed Dockerfile, today's on `node:24.22.1-bookworm-slim` and the
new one on `node:26.15.0-trixie-slim`, then the final one on `node:26.15.0-bookworm-slim`. The cloud session's proxy
needed a thin layer over each official base (apt over HTTPS, the proxy's CA trusted) and `--network host`; the
Dockerfile itself was unchanged. Each answered its health check as uid 1000.

Three Gutenberg books, a plain novel (1342, no images), one with pictures (28885, 38 of them) and one in Romanian
(64597), were converted both ways with `ebook-convert` as uid 1000 with the app's arguments, then measured: pages
and bookmarks, words, pictures, chapter lists, and the count of each of ă â î ș ț. EPUB to PDF was the same in 6.13
and 8.5 (same bookmarks, the same words to within one, the same pictures, every Romanian letter). PDF to EPUB kept the
words, pictures and letters, and lost the chapters above. The final image also converted the Romanian book through
the API: `ready` in about 8 seconds, 118 pages.

Debian 13's calibre layer is 1.34 GB against 805 MB, and its image 2.56 GB against 1.79 GB on disk.
