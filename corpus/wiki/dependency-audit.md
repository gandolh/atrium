---
summary: Where Atrium stands on its dependency audit (2026-12-14). What brief 45 moved and why (better-sqlite3 13.2.0, the overrides, Node 24.24.0, Debian 13 in the image), the one finding left (minimatch 10.2.6 under typedoc, docs build only) with its audit-accepted marker, and what is still unchecked. Read before running npm audit or moving a dependency for security.
updated: 2026-12-14
---

# The dependency audit

The audit of every dependency in the estate on 2026-12-12 found, in Atrium's root lockfile, 52 npm findings
(2 critical, 22 high, 28 moderate), none of them in the running API. It also found Debian 12 in the image past its
regular support (2026-07-11) and Node two security releases behind. [Brief 45](../briefs/done/45-security-updates-debian-13-with-calibre-8-5-node-24-24-0-and-sqlite.md)
moved them on 2026-12-14. A package moves for a known fault, the end of its support, or a fix the repo needs; a
newer version alone is not a reason. The older triage on reachability is D43 in [decisions.md](decisions.md).

## What moved

- **`better-sqlite3` 13.2.0** (SQLite 3.54.1), `@types/better-sqlite3` 9.6.0. It ships its binding in `prebuilds/`, so
  its install script is denied in `allowScripts` and `npm ci` passes with `strict-allow-scripts=true`.
- **Overrides** in the root `package.json`, beside the older ones: `websocket-driver` 0.8.3 and `uuid` 11.1.1 under
  `sockjs` (the docs' dev server), `css-what` 8.1.0 (the docs' build tools), `glob` 14.0.9 under `workbox-build`
  (the service worker's build).
- **Node 24.24.0** in `.nvmrc` and the image, and the image on **Debian 13** (`trixie-slim`), which brings calibre
  from 6.13 to 8.5.
- `npm audit`: 52 findings before, 2 moderate after, both the one below.

## Accepted: minimatch under typedoc

<!-- audit-accepted: minimatch@10.2.6 2026-12-14 -->

`typedoc` 0.28.20, the newest, asks for `minimatch` ^10.2.5 and calls its `matchOne`, which minimatch 11 made
private. The override to minimatch 11 that the brief planned broke the docs build (`mini.matchOne is not a
function`), and no 10.x release carries the fixes for GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 (7.0.0 to 11.0.7).
npm's own offer is `typedoc` 0.23.25, a downgrade. It stays because nothing can reach it: typedoc runs only while
the docs site builds, and matches only the patterns in our own typedoc settings. No user input reaches it, and the
running API and web app never load it. Re-open when a typedoc release accepts minimatch 11
([the todo](../todos/typedoc-keeps-minimatch-10.md)).

## Not checked yet

The image itself. Building it, its health check, and calibre 8.5 against 6.13 on three books both ways (a plain
novel, one with pictures, one in Romanian) wait for the one image build after brief 46. On 2026-12-14 this
session's network refused `deb.debian.org`, so neither image could install calibre. If 8.5 converts worse, the
image goes back to Debian 12, whose long-term support runs to 2028-06-30.
