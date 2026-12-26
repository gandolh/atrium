---
summary: Which version of a published document opens, and what happens to a page read in another one (2026-12-23) — version, page and file are decided together at every opening, a copy says which version it is, and a page read in an older download is kept beside the copy's place until it is sent (2026-12-26).
updated: 2026-12-26
---

# Which version of a document opens

Which of two pages wins, and how it is sent, is on [pwa.md](pwa.md), "Which place wins".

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
  file has replaced the copy meanwhile, the page doesn't become the place here: that is the new version's.
- **Such a page is kept beside the copy's place** (2026-12-26, `asideKeyOf` in `offline-store.ts`), in a record of its
  own whose key has the version too. Only sending it reads it. It is sent when Home opens and when the network is back,
  also while the reader is open, and after the place in the copy: once it is taken, the copy's version isn't read any
  more. A page that this browser read in the copy after it wins, also when the phone's clock is ahead of the server's.
  An answer, a 404 or a version that isn't read any more deletes the record, and removing the download does too.
- **A page that was neither kept nor sent stays in memory** (2026-12-24), the last one of each book and reader: when
  nobody knows its version, or the browser can't keep anything. It is sent with the time it was turned, when Home opens
  and when the network is back, also while the reader is open. A 404, or an answer that its version isn't read any more,
  drops it. Closing the tab loses it.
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
