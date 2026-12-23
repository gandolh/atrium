---
summary: The PWA layer (2026-07-16) — installable shell via vite-plugin-pwa/generateSW with prompt-mode updates, cover-only runtime caching, and offline reading via a three-store IndexedDB (metadata/blobs/progress) with explicit per-book downloads and a progress sync in which the later reading wins (2026-12-23).
updated: 2026-12-23
---

# PWA & offline reading

Shipped 2026-07-16 (2026-07-16). The app is installable, the shell loads from
a service-worker cache, and explicitly-downloaded books are fully readable with
zero connectivity.

## Shell (2026-07-16)

- `vite-plugin-pwa` (**generateSW** — declarative Workbox, no source `sw.ts`),
  configured entirely in [vite.config.ts](../../apps/web/vite.config.ts).
  Anything needing custom SW fetch logic later must migrate to `injectManifest`;
  offline books deliberately did NOT need that (they're read app-side from
  IndexedDB, not intercepted in the SW).
- Manifest colors are the one allowed raw-hex site (`#fcf9f8` = `--paper`).
  Icons in `apps/web/public/` (192/512/maskable/apple-touch).
- Precache includes the pdf.js worker (`mjs` in globPatterns — the reader must
  work offline). **35 entries / ~3047 KiB** as of the Reading Room rework.
- **`woff` is deliberately absent from `globPatterns`** (D33 work): `@fontsource`
  ships a `.woff` fallback beside every `.woff2`, and precaching both spent
  ~299 KiB on a format no browser that can run this app will request. The files
  are still built and served, just not precached.
- **Updates are prompt-mode**: `registerType: "prompt"`, `injectRegister:
  false`, [UpdateToast.tsx](../../apps/web/src/pwa/UpdateToast.tsx)
  (`useRegisterSW`) mounted in the root layout outside the auth gate. Never add
  `skipWaiting`/`clientsClaim` — no silent swap mid-read.
- Runtime caching: **cover thumbnails only** (stale-while-revalidate, 200
  entries), pattern derived from the `VITE_API_URL` **origin** (cover URLs drop
  any base path — see `coverUrl`). No other API caching; auth/freshness stay
  server-driven.
- `scope`/`start_url`/`navigateFallback` all derive from `BASE_PATH`
  (normalized to a trailing slash). Verified against a non-root base.

## Offline reading (2026-07-16)

Locked product decisions: explicit per-book download (no auto-cache), IndexedDB
storage, progress sync without a mutation queue (the later reading wins, below), cached content
readable offline without re-auth, upload/delete online-only.

- [offline-store.ts](../../apps/web/src/lib/offline-store.ts): typed IndexedDB
  wrapper, DB `ebook-reader:offline` **v2**, three stores — `books` (metadata
  snapshot, no blob), `files` (id → blob), `progress`
  (`{fraction, locator, updatedAt, syncedAt}`). The blob/metadata split is
  load-bearing: snapshot refreshes and listings must never deserialize or
  rewrite blobs (a v1 single-store design thrashed ~100s of MB per Home visit).
  v1→v2 upgrade migrates blobs in the versionchange transaction.
- Open path: `useHydrateBook` checks the offline store first (even online);
  miss → network as before. The file comes from there, the place from the server (below). Reader renderers unchanged — they still consume an
  in-memory `File`.
- **A document published from LaTeX asks whether its file is still the newest** (2026-12-23), because publishing again
  replaces it. The copy keeps the `ETag` of its download, and opening sends it as `If-None-Match` together with the
  question for the place (`newerFileToOpen` in `use-hydrate-book.ts`). On 304, on a failure, or after three seconds of
  silence, also in the middle of the file, the copy opens. A newer file opens at the page the server has, and replaces
  the copy. One that comes too late replaces the copy only, for the next opening. A copy without an `ETag` is fetched
  once more. A document that is only still loaded from before, and not downloaded, asks too. Books never do.
- Library: `useLibraryList` serves cached rows + `isOffline` when `GET /library`
  fails; `useOfflineDownload` powers the cover toggle
  ([OfflineToggle.tsx](../../apps/web/src/library/OfflineToggle.tsx), top-left
  on the card), the storage caption in `LibraryHeader`, and remove.
- Progress: every debounced sync tick also writes the local row;
  `useReconnectProgressSync` (mounted once on Home) flushes pending rows
  (`updatedAt > syncedAt`) **once** on start/`online` — guarded by an in-flight
  latch and identity-stable row arrays (review caught a live 3×-duplicate-PATCH
  bug from unstable references; fixed and re-verified at exactly 1 PATCH).

## Which place wins (2026-12-23)

The later reading, not the later sending. Only the server compares times, because a phone's clock can be wrong.

- **A pending row is sent with `readAt`,** the time kept on the phone (`sendPendingPlace` in `use-progress-sync.ts`).
  The server stores it with that time unless its own row is later, and answers 200 with the place it has either way. A
  `readAt` in the future counts as now. The phone takes the place in the answer, unless a page was turned meanwhile.
- **Every other write has no `readAt`** and counts as read now. An API from before this ignores the field, and a phone
  app from before this doesn't send it: for both the later sending wins, as it did.
- **A book whose file is in the browser asks for its place when it opens,** downloaded or still loaded from before. A
  pending row is sent first, and its answer is the place. It waits two seconds at most, the list of books included
  (`useOpening`), then opens at the phone's own place. A server that refuses at once costs no wait.
- **After such an opening nothing is sent before the first page turn** (`isOwnPlace`): the place on the screen may be
  the older one. The write that remembers which of two converted copies was open waits too. An EPUB moves a little
  while it is laid out, so it opened where it first stands still, unless that is past the place it was given. Moving
  after that counts as a page turn, also when a resize or continuous scrolling caused it.
- **A page of a LaTeX document belongs to one version,** and without a network the reader can't say which. When the
  document has only one, the pending row is sent as that one's. Otherwise the server gets the time and the fraction
  without the page, and the page stays on the phone: as long as the server's time is that of this reading, the document
  opens at the phone's page (`laterPage` in `offline-store.ts`). A later reading elsewhere wins like for any book. The
  version that becomes known after the opening is not a page turn.
- **The reader sends only for a book it has opened itself** (`isOpen`). While Home is on its way in, the router draws the
  reader once more, and that one would send the place again with the time of leaving.

`apps/api/test/reading-place.test.ts` has the server's half and `apps/web/e2e/reading-place.spec.ts` the phone's.
`downloaded-document.spec.ts` beside it has the new version of a document.

## Known edges

- When the server is slow and a document's old copy opened, the version menu still names the newest version, because it
  goes by the server's list. The next opening is right.
- With zero downloads, going offline shows the plain error state (there's
  nothing cached to fall back to) — `isOffline` only flips when cached rows
  exist.
- Deploy prerequisite: service workers require HTTPS in production.
- E2E evidence (2026-07-16, real browser): download → offline reload → banner +
  downloaded covers → EPUB opens/pages/resumes at exact CFI → PDF opens →
  reconnect PATCHes exactly once; v1→v2 migration exercised against a live
  profile; update toast exercised across a real rebuild.
