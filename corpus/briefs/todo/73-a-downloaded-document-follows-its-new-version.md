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
