# Brief 74: Every book has a name, and an empty file is refused

**Depends on:** none.

**Builder:** Sonnet: one fallback, one size check and their tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A book in the library always has a name and something to open. Two kinds of file break that today.

- **An EPUB whose title is empty** becomes a book with no name.
  `apps/api/src/features/library/extract.service.ts:103-106` answers an empty text for `<dc:title></dc:title>`, and
  the `??` in line 227 falls back to the file's name only when there is no title at all. PDFs and music already fall
  back.
- **A file of 0 bytes** becomes a book that can't be opened, from the upload and from the inbox. The inbox also takes
  the original away. A download that broke off leaves such a file.

Both were run in a copy on 2026-12-22.

## Decisions

All settled. None is open.

- **A title of nothing but spaces counts as none.** The file's name takes its place. The author, the series and the
  subjects follow the same rule: empty means missing.
- **0 bytes are refused.** The upload answers 400 with "This file is empty.". The inbox moves the file to `rejected/`
  with the reason in the log, as it does for one that is too large (`inbox.service.ts:64`). `isFileSizeValid` stays as
  it is, so each caller can say which of the two it was.
- **Books that are already in the library with no name stay.** They can be renamed on their page.

## Files you OWN

- `apps/api/src/features/library/extract.service.ts`, `inbox.service.ts`, `routes.ts` and `service.ts` (the size
  check), and their tests

## Files you must NOT touch

- `apps/web/`, the conversion

## What to do

1. Write the tests: an EPUB with an empty title, one with spaces, and 0 bytes through both ways in.
2. Make the two changes.

## Acceptance

- The two EPUBs carry their file's name.
- An empty upload answers 400 and leaves no row and no file. An empty file in the inbox is in the refused folder and
  in no list.
- `npm run check` exits 0. Deploy step: the API, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 74)". Needs the API deploy, the owner's.

- **A title of exactly nothing already fell back** to the file's name, so only the spaces were broken: the test with an
  empty title passed before the change.
- **`importBook` refuses 0 bytes before it writes the `.adding` marker.** The inbox says it itself, before the import.
- **An empty download in Discover** answers as a failed download, a case the brief didn't name
  (`features/catalog/service.ts`).
