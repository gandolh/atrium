---
summary: How the app is put together — the npm-workspaces monorepo (web/api/shared), the API's feature folders (routes/service/store, the house code structure), Knex migrations, the auth guard, and the upload→store→read data flow.
updated: 2026-12-23
---

# Architecture

## Monorepo (npm workspaces)

```
ebook-reader/
  package.json            root — workspaces + orchestration scripts
  apps/
    web/                  React + Vite frontend
    api/                  Node + Fastify backend
  packages/
    shared/               Zod schemas + inferred TS types
```

Root `workspaces` is `["packages/shared", "packages/typeset", "apps/*"]`, dependencies first on purpose: npm runs
`--workspaces` scripts in declaration order and the apps compile against the packages' built `dist/` (2026-10-03). `pretypecheck` and `pretest` run `build:packages` first, so a fresh clone typechecks and tests without a manual build (2026-10-27). `npm run dev`
builds both packages, then runs web + api + a `tsc --watch` on typeset. Plain npm, no Turborepo. TypeScript throughout.

## Dependency direction
```
apps/web  ─┐
           ├─►  packages/shared   (Zod contract + types)
apps/api  ─┘
```
`packages/shared` depends on nothing internal. Neither app depends on the other.

## Data flow

**Library (D24–D26) — the new front door:**
```
web: file upload ──POST /library──► api: validate (Zod) → store original on disk
                                          → extract cover (EPUB OPF / PDF pg1)
                                          → write thumbnail to images/thumbnails/
                                          → INSERT book row (SQLite)
     gallery of cover cards ◄─GET /library─◄ list rows (metadata only)
     cover img ◄──GET /library/:id/cover──◄ stream file from disk
     open to read ◄─GET /library/:id/file─◄ stream original from disk → reader
     progress saved ──PATCH /library/:id/progress──► UPSERT active PROFILE's reading_progress row (D31/D35)
     remove ──DELETE /library/:id──► delete row + file + thumbnail
```

Since 2026-07-16: extraction also pulls `series`/`seriesIndex`/
`subjects` (EPUB OPF; best-effort PDF Info) with a one-time startup backfill
for older rows, and books carry `source`/`source_id` provenance
(`upload` | `gutenberg` | `latex` | `inbox`). Two catalog routes sit beside the library:
`GET /catalog/gutenberg` (searches Atrium's own copy of the Gutenberg catalog,
`catalog.db`, since 2026-11-30; D64, [discover.md](discover.md)) and
`POST /library/import` (downloads a Gutenberg EPUB server-side from the PGLAF
mirror or gutenberg.org, size-capped, then reuses the exact upload pipeline above). The library home groups by
author/series/subject behind a Shelves ⇄ Stacks view toggle; the drilled
group lives in the `?g` search param.

Since the media library (2026-07-16) the library is a **media library**: formats widened to
pdf/epub/**mp3/mp4/webm** with `kind` (`book|audio|video`) +
`duration_seconds` columns. mp3 metadata (`music-metadata`, pure JS) maps
artist→author, album→series, track→series_index, genre→subjects — so grouping
works on music unchanged — with embedded art as a square 400×400 cover.
`GET /library/:id/file` honors **HTTP Range** (206/`Content-Range`, 416,
`Accept-Ranges: bytes` always) for seek/scrub; `/read` branches on `kind` to
lazy `AudioPlayer`/`VideoPlayer` (native controls, a plain `src` the
`atrium_session` cookie rides on, per-profile resume via the same
`reading_progress` PATCH). Offline downloads remain
books-only; no transcoding (ffmpeg serves the [music fetch](music-fetch.md) only).

**Accounts are atrium's own (D58)**, on Ward's vendored library (`apps/api/vendor/ward`): an `onRequest` guard in front of everything, the library's plugin first and then atrium's hook (`plugins/auth/index.ts`). Its tables are `auth_users`, `auth_sessions`, `auth_ward_links`; the boot task `db/ward-subjects.ts` made every D53-era subject a local user with that id.
```
every request ──atrium_session cookie (Path=/atrium-api)──► session row (opaque token, stored hashed)
     → 401 unauthorized   (no/expired session; the web gate shows atrium's login page in place; the LaTeX and Notes editors keep unsaved work on the device, web lib/unsaved-stash.ts)
     → Ward-originated session, checked with Ward (30 s cache): ended → 401 ward_session_ended · down → 401 ward_unavailable
     → role jukebox off its allowlist → 403 JUKEBOX_ROLE_FORBIDDEN
     → else: Default profile on first contact, then request.auth + request.authProfile (per session, profile_selections)
```
Public: `GET /health`, `OPTIONS`, and the library's sign-in routes. The library's routes sit under `/auth` (the browser's `/atrium-api/auth/...`): password sign-in, sign-out, password change, and "Sign in with Ward" (an OpenID Connect flow with its callback at `/atrium-api/auth/ward/callback`), link, unlink and set-password. Ward is optional: with no `WARD_OIDC_ISSUER` the app has local accounts only.
**The `jukebox` role (D55)** is the only atrium role the guard reads. An account whose role is `jukebox` (the Discord bot's) is `request.jukeboxOnly` and reaches only `/jukebox/*` and `GET /library/:id/file` / `/cover`, matched on the route pattern. The file and cover handlers then refuse anything that isn't `audio`. Its own `/auth/*` routes stay open to it. Everything else is 403 `JUKEBOX_ROLE_FORBIDDEN`. Any other role is full access.

**Reading (100% client-side once the file is fetched):**
```
open library book → GET /library/:id/file → PDF?  → react-pdf viewer
                                           → EPUB? → react-reader viewer
```

**Convert — an async job producing a linked library row (D34):**
```
reader ──POST /library/:id/convert──► api: 202, job starts (one at a time, 24h ceiling)
                                            spawn ebook-convert (+--enable-heuristics on PDF→EPUB)
                                            quality gate → ready | poor
       ◄── poll GET /library/:id ────       insert CONVERTED row (converted_from = source)
       reader switches format = open the other book id
```
Both directions. The converted book is read in-app, not downloaded — the
stateless `POST /convert` and its temp-file workspace are gone (D34 revises
D1/D15). See [conversion.md](conversion.md).

## Server-side storage (D25)
```
apps/api/
  data/library.db            SQLite (better-sqlite3) — books, profiles, profile_selections, reading_progress, notes, LaTeX projects
  library/<id>.<ext>         original uploaded PDF/EPUB files
  images/thumbnails/<id>.jpg extracted cover thumbnails
```
Every storage root is **gitignored** and independently redirectable by env. There are **six** (D39; the LaTeX editor added two, the inbox one):

| Env var | Holds |
|---|---|
| `LIBRARY_DATA_DIR` | the SQLite database |
| `LIBRARY_FILES_DIR` | uploaded book/music/video files |
| `THUMBNAILS_DIR` | cover thumbnails |
| `LATEX_PROJECTS_DIR` | LaTeX project working trees |
| `DOCUMENT_VERSIONS_DIR` | published version PDFs and project zips |
| `INBOX_DIR` | files waiting to be imported ([inbox.md](inbox.md)) |

**Redirect all six together** to point a test at a scratch root. Redirecting
only some of them leaves the rest pointing at real data — redirecting the
database alone is how a verification run destroyed a book on 2026-08-25, and
the same trap now has six doors instead of three.

The DB stores **metadata only, never paths** (D39). A file's location is
*derived* — `paths.ts` is the single definition: an original is
`filePathFor(id, format)`, a cover is `coverPathFor(converted_from ?? id)`,
that last being D34's linked-row rule (a converted book shares its source's
thumbnail). Bytes live on disk; the disk is also the sole authority on whether
a cover exists, so `hasCover` is a `stat` rather than a column and cannot drift.

Tables (created by `src/db/migrations/`, queried by each feature's store):
- `books`: `id, title, author, format, size_bytes, progress, created_at,
  last_opened_at, series, series_index, subjects, source, source_id, kind,
  duration_seconds, converted_from, convert_status, convert_error,
  convert_started_at` — shared library, install-wide (there is no `user_id`;
  only progress and notes are scoped). The `progress` column is legacy —
  per-profile progress lives in `reading_progress`. `file_path`/`cover_path`
  were dropped by D39.
- `latex_projects`: `id, profile_id → profiles ON DELETE CASCADE, title,
  entrypoint, compile_status, published_book_id → books ON DELETE **SET NULL**,
  created_at, updated_at` — per-profile LaTeX drafts (2026-08-27). The `SET NULL`
  is load-bearing: deleting the published entry must not delete the draft, or
  vice versa.
- `document_versions`: `id, book_id → books ON DELETE CASCADE, version_no,
  published_at`, unique on `(book_id, version_no)` — one publish each. **No path
  columns** (D39); both artifacts derive from the version id.
- `books` also carries the convert link (D34): `converted_from` (FK to
  `books.id`, `ON DELETE CASCADE`, unique — at most one conversion per source),
  plus `convert_status` / `convert_error` / `convert_started_at`. The three list
  statements filter `converted_from IS NULL`, which is what keeps one card per
  book — and what search, chips, grouping and counts all inherit, since they run
  client-side over that list.
- `profiles`: `id, subject, name, color, is_default, preferences, created_at`,
  unique on `(subject, name)`, where `subject` is the account's id (D58; the
  Ward subject under D53, and still equal to it for those accounts; no FK) —
  the people inside one account (D35). `preferences` is a JSON blob (theme,
  font settings, page mode, TOC sidebar), which is why D9 no longer holds for
  those four.
- `profile_selections`: `(subject, sid) PK → profile_id → profiles ON DELETE
  CASCADE, updated_at` — which profile a device last activated, keyed on the
  session's id hash so switching on one device does not switch the others
  (`db/profile-selection-store.ts`).
- `reading_progress`: `(profile_id, book_id) PK` → `progress, locator,
  updated_at` (when it was read), both FKs `ON DELETE CASCADE` — progress + resume position, keyed
  on the **profile** since D35 (was `user_id`; the composite PK meant SQLite
  could not ALTER it, so the profiles work (2026-08-25) rebuilt the table).

## Backend layering (`apps/api/src`)

Features under `features/<name>/`, each **routes** / **service** / **store**, used through
its `index.ts`, plus `plugins/`, `db/`, `lib/`, `config.ts` and `server.ts` (D47, D62).
Full layout, per-layer rules and migrations: [api-layering.md](api-layering.md).

## Frontend stack (`apps/web`)
- **TanStack Router** — routes between views (home/upload ↔ reader).
- **TanStack Query** — library/notes/profile queries; the convert control polls
  `GET /library/:id` at a flat 30s while a conversion is running (D34).
- **Zustand** — in-memory reader state (current page, theme, font settings).
- **Zod** — client-side file validation (shared schemas).
- **Tailwind** + **Base UI** (`@base-ui/react`) — styling + unstyled accessible
  primitives (drawer, popover, slider, tabs) for the reader chrome.
- **react-pdf** (PDF.js) — PDF rendering.
- **react-reader** (epub.js) — EPUB rendering.

## Backend stack (`apps/api`)
- **Fastify** + `@fastify/multipart` (upload). No CORS since the local dev loop (2026-10-03): nothing calls the API cross-origin.
- **Knex** over **`better-sqlite3`** (D24 as revised by D47) — same driver,
  still synchronous underneath, but every query is a promise. One connection in
  the pool, which is what keeps transactions exclusive and `foreign_keys` (a
  per-connection pragma) a property of the database.
- **Library routes** (D24): `POST /library`, `GET /library`, `GET /library/:id`,
  `GET /library/:id/file`, `GET /library/:id/cover`,
  `PATCH /library/:id/progress`, `DELETE /library/:id`, and the convert pair
  `POST /library/:id/convert` / `DELETE /library/:id/convert` (D34).
- **Auth guard** (D58, `plugins/auth/`, library in `vendor/ward/`): see the diagram above; a stale selected profile falls back to the default, never a 401.
- **Cover extraction** (D26): EPUB OPF manifest cover; PDF page-1 render → JPEG.
- **Conversion** (D34): `POST`/`DELETE /library/:id/convert`, an async job
  shelling out to Calibre `ebook-convert`; the stateless `POST /convert` is gone.

## Client↔server wiring
One origin in development as in the deploy (D54): the web dev server proxies
`/atrium-api` (prefix stripped), which also carries Ward's callback; there is no
`/ward` proxy since D58. The API sends no CORS headers.

See [reader.md](reader.md) and [conversion.md](conversion.md) for the two
subsystems in detail.
