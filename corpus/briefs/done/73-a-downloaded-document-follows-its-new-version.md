# Brief 73: A downloaded document follows its new version

**Depends on:** 68, which changes the same open path.

**Builder:** Sonnet: one conditional request in the open path.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A document published from LaTeX and downloaded for offline reading stays on its first version for ever, and the reader
says it is the newest.

The open path takes the copy in the browser first, also with network (`apps/web/src/lib/use-hydrate-book.ts:108-120`),
and nothing ever replaces its bytes. That is right for a book, which never changes. A published document does. The
version menu then marks the loaded file as the newest version without looking
(`apps/web/src/reader/chrome/VersionPicker.tsx:76-79`). In a browser on 2026-12-22 the menu said "Version 2" over the
text of version 1. The place is then saved against version 2 too.

The file route already answers with an `ETag` that follows the file on disk, and with 304 when nothing changed.

## Decisions

All settled. None is open.

- **Only documents with `source` "latex" ask.** Books keep opening straight from the copy.
- **The `ETag` of the download is stored with the copy.** On opening with network, the reader asks for the file with
  `If-None-Match`. On 304, on a failure or after 3 seconds without an answer it opens the copy. On 200 it opens the
  new file and stores it in place of the old one.
- **A copy from before this change has no `ETag`** and is fetched again once.
- **Without network the version menu is not shown,** as today.

## Files you OWN

- `apps/web/src/lib/use-hydrate-book.ts`, `offline-store.ts`, `library-api.ts`, `use-library.ts` (the download) and
  their tests

## Files you must NOT touch

- `apps/api/`, `VersionPicker.tsx`

## What to do

1. Keep the `ETag` when a file is downloaded.
2. Add the conditional request to the open path.

## Acceptance

- Publish, download, publish again, open: the pages are version 2's, and after a reload without network they still
  are.
- With the server down the old copy opens in about three seconds at most.
- Opening a downloaded EPUB sends no request for its file.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Done. The commit ending in "(brief 73)". How it works now is in [pwa.md](../../wiki/pwa.md), "Offline reading".

- **The copy keeps the `ETag` of its download,** and opening a document asks for the file with it. 304, a failure or
  three seconds of silence open the copy. 200 opens the new file and replaces the copy.
- **It is asked together with the reading place,** so a silent server costs three seconds in all. The three seconds
  start again with each piece of the new file, so a slow network still gets it, and a file that stops halfway doesn't
  hold the copy back.
- **An answer that comes too late** changes nothing on the screen and is kept for the next opening. A download that was
  removed meanwhile isn't brought back.
- **The new version opens at the page the server has for it,** not at a page read in the old copy.
- **More than the brief says:** a document that isn't downloaded, but still loaded from an opening before, had the same
  fault in the same place. It asks too.
- Tests: `apps/web/e2e/downloaded-document.spec.ts`, which needs a running server. What it shares with
  `reading-place.spec.ts` moved to `e2e/devices.ts`.
- **Left open:** when the server is slow and the old copy opened, the version menu says the newest version over the old
  text, and a page turned there counts for the newest. `VersionPicker.tsx` was not to be touched. The next opening is
  right.
- **Deploy:** the web app only, the owner's.
