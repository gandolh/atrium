---
summary: The PWA layer (2026-07-16) — installable shell via vite-plugin-pwa/generateSW with prompt-mode updates, cover-only runtime caching, and offline reading via a three-store IndexedDB (metadata/blobs/progress) with explicit per-book downloads and a progress sync in which the later reading wins (2026-12-23).
updated: 2026-12-26
---

# PWA & offline reading

Shipped 2026-07-16 (2026-07-16). The app is installable, the shell loads from
a service-worker cache, and explicitly-downloaded books are fully readable with
zero connectivity.

## Shell (2026-07-16)

- `vite-plugin-pwa` (**generateSW** — declarative Workbox, no source `sw.ts`), configured entirely in
  [vite.config.ts](../../apps/web/vite.config.ts). Anything needing custom SW fetch logic later must migrate to
  `injectManifest`; offline books deliberately did NOT need that (they're read app-side from IndexedDB, not intercepted
  in the SW).
- Manifest colors are the one allowed raw-hex site (`#fcf9f8` = `--paper`). Icons in `apps/web/public/`
  (192/512/maskable/apple-touch).
- Precache includes the pdf.js worker (`mjs` in globPatterns — the reader must work offline). **35 entries / ~3047 KiB**
  as of the Reading Room rework.
- **`woff` is deliberately absent from `globPatterns`** (D33 work): `@fontsource` ships a `.woff` fallback beside every
  `.woff2`, and precaching both spent ~299 KiB on a format no browser that can run this app will request. The files are
  still built and served, just not precached.
- **Updates are prompt-mode**: `registerType: "prompt"`, `injectRegister: false`,
  [UpdateToast.tsx](../../apps/web/src/pwa/UpdateToast.tsx) (`useRegisterSW`) mounted in the root layout outside the
  auth gate. Never add `skipWaiting`/`clientsClaim` — no silent swap mid-read.
- Runtime caching: **cover thumbnails only** (stale-while-revalidate, 200 entries), pattern derived from the
  `VITE_API_URL` **origin** (cover URLs drop any base path — see `coverUrl`). No other API caching; auth/freshness stay
  server-driven.
- `scope`/`start_url`/`navigateFallback` all derive from `BASE_PATH` (normalized to a trailing slash). Verified against
  a non-root base.

## Offline reading (2026-07-16)

Locked product decisions: explicit per-book download (no auto-cache), IndexedDB storage, progress sync without a
mutation queue (the later reading wins, below), cached content readable offline without re-auth, upload/delete
online-only.

- [offline-store.ts](../../apps/web/src/lib/offline-store.ts): typed IndexedDB wrapper, DB `ebook-reader:offline`
  **v2**, three stores — `books` (metadata snapshot, no blob), `files` (id → blob), `progress` (`{fraction, locator,
  updatedAt, syncedAt}`). The blob/metadata split is load-bearing: snapshot refreshes and listings must never
  deserialize or rewrite blobs (a v1 single-store design thrashed ~100s of MB per Home visit). v1→v2 upgrade migrates
  blobs in the versionchange transaction.
- Open path: `useHydrateBook` checks the offline store first (even online); miss → network as before. The file comes
  from there, the place from the server (below). Reader renderers unchanged — they still consume an in-memory `File`.
- **A document published from LaTeX may have another version by now** (2026-12-23). The version that opens is settled
  with the server at every opening, and its file replaces the copy
  ([below](#which-version-of-a-document-opens-2026-12-23)). Books never ask.
- Library: `useLibraryList` serves cached rows + `isOffline` when `GET /library` fails; `useOfflineDownload` powers the
  cover toggle ([OfflineToggle.tsx](../../apps/web/src/library/OfflineToggle.tsx), top-left on the card), the storage
  caption in `LibraryHeader`, and remove.
- Progress: every debounced sync tick also writes the local row; `useReconnectProgressSync` (mounted once on Home)
  flushes pending rows (`updatedAt > syncedAt`) **once** on start/`online` — guarded by an in-flight latch and
  identity-stable row arrays (review caught a live 3×-duplicate-PATCH bug from unstable references; fixed and
  re-verified at exactly 1 PATCH).

## Which place wins (2026-12-23)

The later reading, not the later sending. Only the server compares times, because a phone's clock can be wrong.

- **A pending row is sent with `readAt`,** the time kept on the phone (`sendPendingPlace` in `use-progress-sync.ts`).
  The server stores it with that time unless its own row is later, and answers 200 with the place it has either way. A
  `readAt` in the future counts as now. The phone takes the place in the answer, unless a page was turned meanwhile.
- **So is a page of a document that opened without the server's word** ([below](#which-version-of-a-document-opens-2026-12-23)),
  when the answer about the versions took more than three seconds (2026-12-24, on the clock of `performance.now()`). After
  a quicker one the page counts as read now, so a phone whose clock is behind doesn't lose it.
- **Every other write has no `readAt`** and counts as read now, but for the opening of a book (below). An API from
  before this ignores the field, and a phone app from before this doesn't send it: for both the later sending wins, as it
  did.
- **A book whose file is in the browser asks for its place when it opens,** downloaded or still loaded from before. A
  pending row is sent first, and its answer is the place. It waits two seconds at most, the list of books included
  (`useOpening`), then opens at the phone's own place. A server that refuses at once costs no wait.
- **An answer that is late doesn't replace a page read since** (2026-12-24). The `updatedAt` of the place here is remembered
  when the server is asked, and compared in the transaction that writes (`putServerPlace`, `replaceOfflineFile`). A page
  that was only sent meanwhile keeps its `updatedAt` and doesn't count as read since.
- **An answer is for one opening.** After another book was open, a converted copy too, the server is asked again, because
  this one may have been read on since the last answer.
- **Saving a book for offline reading asks for its place too,** once the file is here. The list on the screen may be older
  than what was read elsewhere, and the copy may be opened before there is another list. The download is done after two
  seconds without an answer, and one that comes later is still kept.
- **A page that was just read is always still to be sent,** also when the phone's clock was set back since the last one
  (`putLocalProgress`).
- **After an opening at the phone's own place nothing is sent before the first page turn** (`isOwnPlace`): the place on
  the screen may be the older one. The write that remembers which of two converted copies was open waits too. An EPUB
  moves a little while it is laid out, so it opened where it first stands still, unless that is past the place it was
  given. Moving after that counts as a page turn, also when a resize or continuous scrolling caused it.
- **The opening of a book is sent with the time at which the server was asked for its place** (of a pair since
  2026-12-24, of every book since 2026-12-25), so a page turned on another device since stays the server's. The reader
  sends it a second after the opening (`openingAt` in `use-progress-sync.ts`), and of a pair another write remembers which
  of the two was open (`routes/read.tsx`). The first page turn counts as read now again.
- **The price is a phone whose clock is behind the last reading:** an opening alone leaves the book's last reading as it
  was, until the first page turn. Of a pair the other one may open next time.
- **The pages of an open book are its opener's.** `setLoadedBook` is told whose place it is, also when the profile changed
  while the book was opening or another version is picked (2026-12-24).
- **A place read without a network goes first,** also when the book isn't downloaded and Home wasn't open in between.
- **The reader sends only for a book it has opened itself** (`isOpen`). While Home is on its way in, the router draws the
  reader once more, and that one would send the place again with the time of leaving.
- **Home gives the places kept here only a list that has just come from the server** (2026-12-24), never the one
  react-query kept: that one may be older than a page this device has sent since. A new list that says the same is the
  same array, so the effect in `useLibraryList` hangs on when the list came (`dataUpdatedAt`), for each profile and order.
- **When a write of a place is answered, no list is fetched** (2026-12-24, `takeIntoLists` in
  `use-progress-sync.ts`). Three things happen first, before the place here is marked as sent. A list of that reader
  that is on its way is dropped, its first fetch too: it was asked for before the answer and may have the place from
  before. The book's row in every list that is kept takes the answer's row, in each order. The lists are marked as old,
  so Home asks again when it is drawn next with a network. Only a list that was dropped while it is drawn is asked for
  again, or Home would wait for one that never comes. A page turn that is sent costs one small write, and Home drawn
  without a network shows the new place on the book's row.
- **A book and its converted copy have one row in a list,** with the place of the two that was read later. An answer for
  either goes by that rule too (2026-12-25, `rowAfter`), so the kept row says what the server's next list will say.
- **A list that took a row keeps its order and the time it came** (`updatedAt` of `setQueryData`). Home would take a
  list with a new time for one that has just come, and hand its other rows to the places kept here.
- **Of two page turns of one browser the later one wins, whichever write arrives first** (2026-12-24). A browser makes
  an id once and counts its page turns in one record among the places (`countPageTurn` in `offline-store.ts`), and
  each write of a page carries `device` and `turn`. From the browser its row is from, the server takes only a higher
  count, whatever the times say; otherwise the times decide. A list, a download and a new version replace a place's
  record, so the count is not kept there.
- **The write on the way out of the reader can't wait for a transaction:** it goes with one of the eight counts
  that an earlier one held back and wrote down as used, the lowest first (2026-12-26, `pageTurnAhead`). After the eighth
  it goes with none. An API or a web app from before knows no count, and the later arrival wins for them as it did: the
  API is deployed first.
- **A browser whose count is behind the server's counts on from there** (2026-12-26, `sendPage` and `countOnFrom`):
  its data was put back from an older copy, or another tab was ahead. The answer to a write says the count of the row,
  to the browser the row is from and to no other. The page is sent once more with a count above that, and with the time
  it was read. Only when it is still the one kept here, and was read after the row's `lastReadAt`: without the first a
  slow earlier write would win, without the second an old unsent page from the older copy. An API from before doesn't say
  its count, and a web app from before doesn't read it: for both such a page is lost, as it was.
- **An answer for a page is taken once** (2026-12-24). The same page can go twice, by an opening whose answer is slow and
  by Home, and the answer that comes second may be the earlier one, from before a page turned elsewhere arrived.
  `markLocalProgressSynced` takes the server's place only while the page is still to be sent.
- **An answer marks the page turn it is for, and no other** (2026-12-25). It goes by the count, so a clock that is set
  back between two page turns can't pass the second one off as sent. Where the place here or the answer has no count,
  the times decide.

`apps/api/test/reading-place.test.ts` has the server's half and `apps/web/e2e/reading-place.spec.ts` the phone's.
`apps/web/e2e/progress.replay.spec.ts` has the paths that the checked model found.
`downloaded-document.spec.ts` beside it has the new version of a document.

## Which version of a document opens (2026-12-23)

**A page counts in the version it was read in, and in no other** ([latex.md](latex.md)). `document-version.ts` has the
rules, `use-hydrate-book.ts` uses them in one place, and the version menu only shows and switches.

- **The version is the one the server has a place in for this reader, or else the newest.** The server is asked for the
  place and the versions at every opening, so version, page and file are decided together. A download goes by the same
  rule.
- **The copy says which version it is** (`versionId`), and so does every page read in it. When another version is to
  open, its file is fetched and takes the copy's place. When it's the same one, no file is asked for.
- **The new file is asked for once the server has said version and page,** so a new version never opens at a guessed
  page. It gets a second more than the two, and three between two pieces of it. When it comes too late the copy opens,
  and the file goes on coming for the next opening, which joins it.
- **Silence ends no download.** One that has been silent for half a minute isn't joined: the next opening starts it anew.
  Books go by the same rule.
- **A page read without a network is sent when its version is still the newest, or the one the server has.** Otherwise
  a new version came out since, and that starts at its own page, like for everybody who was in the version before.
- **A copy from before 2026-12-23 doesn't say its version.** Its bytes are compared with the versions of the same size,
  once, before its place is sent.
- **After an opening without the server's word** a page turn asks for the versions first: the copy may be an old one,
  whose pages no longer count. When that answer takes long, the page is sent with the time it was turned. When the new
  file has replaced the copy meanwhile, the page of the old one isn't kept here: the place here is the new version's.
- **A page that was neither kept nor sent stays in memory** (2026-12-24), the last one of each book and reader. It is sent
  with the time it was turned, when Home opens and when the network is back, also while the reader is open. A 404, or an
  answer that its version isn't read any more, drops it. Closing the tab loses it.
- **Another version that is picked counts like a page turn,** also when it opens at the same page. No page is cut to a
  number of pages before the file on the screen has said its own.
- **Deleting a version ends the places in it.** Whoever was in it opens the newest one that is left, at its
  start.

| The copy | The server has a place in | Read on without a network | Not read |
|---|---|---|---|
| The only version | that one, or none | the phone's page | the server's page, or the start |
| The newest of two | the newest | the phone's page | the server's page |
| The newest of two | none | the phone's page | the start |
| The newest of two, from before 2026-12-23 | the older | the phone's page in the newest | the older, at the server's page |
| The older of two, because the reader is in that one | the older | the phone's page in the older | the older, at the server's page |
| The older, and a newer came out since | the newer | the newer, at the server's page | the same |
| The older, and a newer came out since | none | the newer, at the start | the same |

`apps/web/e2e/document-place.spec.ts` has each row.

## Known edges

- **The three ways an older place won are closed** (2026-12-24, found by the checked model in
  `.claude/skills/verify-reading-place/` and replayed): two page turns on a slow network
  ([brief 94](../briefs/done/94-the-page-turned-last-wins-when-its-write-arrives-first.md)), the list Home kept
  written over a page that was just sent, and one answer taken twice
  ([brief 93](../briefs/done/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md),
  [brief 95](../briefs/done/95-a-page-that-is-sent-no-longer-fetches-the-whole-library.md)).
- **A page with a count that is behind the server's is lost when the phone's clock is behind the last reading too:**
  browser data put back from an older copy, or the second of two tabs on one book. Nothing says then that it is the
  later page. It ends when the clock has passed that reading, or the count the server's.
- **The row in a kept list is from the answer that was taken last,** which need not be the one the server gave last.
  When two answers for one book are taken the other way round, the row has the earlier place until the next list
  comes. The place kept for reading without a network is not changed by it. Home's list stays in its old order until
  then too.
- **After a write without a count the server goes by the times** (2026-12-25). When the first page turned after a load
  goes on the way out, and the clock is then set back to before the server's time, a next page that couldn't be sent at
  once loses to it.
- A page turned on one device while a write without a time is still on its way from another loses to that write. Only
  the server compares times, and it takes such a write as read when it arrives.

- Without a network a document's copy may stand at a page of another version, when Home has heard of that place and not
  the version it is in. What is read on there is sent only when the copy is the newest version, and then it replaces the
  place in the older one. Pages read on in an old copy are not sent.
- With zero downloads, going offline shows the plain error state (there's nothing cached to fall back to) — `isOffline`
  only flips when cached rows exist.
- Deploy prerequisite: service workers require HTTPS in production.
- E2E evidence (2026-07-16, real browser): download → offline reload → banner + downloaded covers → EPUB
  opens/pages/resumes at exact CFI → PDF opens → reconnect PATCHes exactly once; v1→v2 migration exercised against a
  live profile; update toast exercised across a real rebuild.
