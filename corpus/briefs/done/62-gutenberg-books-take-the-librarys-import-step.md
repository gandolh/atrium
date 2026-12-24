# Brief 62: Gutenberg books take the library's import step

**Depends on:** none.

**Builder:** Sonnet: one function instead of two.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

A book from Project Gutenberg enters the library the way an uploaded one does.

`apps/api/src/features/catalog/service.ts:68-139` repeats `importBook`
(`apps/api/src/features/library/service.ts:63`): write the file, read its details, make a cover, add the row, clean
up. The two have drifted. `importBook` writes to a name ending in `.uploading` and renames it, so a start after a kill
removes what was left. The other one writes the final name, so a kill in between leaves a file that no row names and
nothing deletes.

## Decisions

All settled. None is open.

- **`importBook` accepts `source: "gutenberg"`, the book's id there and a title to fall back on.** The catalog calls
  it with the downloaded bytes.
- **The route's answers stay**, "not found", "no EPUB" and "too large" among them, and so do `source` and `source_id`
  in the row.

## Files you OWN

- `apps/api/src/features/catalog/service.ts`, `apps/api/src/features/library/service.ts` and their tests

## Files you must NOT touch

- The inbox and the upload route

## What to do

1. Test the Gutenberg route first, against today's code: the row, the cover and the three refusals.
2. Extend `importBook`, call it, and delete the copy.

## Acceptance

- Those tests pass before and after, unchanged. A kill before the row leaves only an `.uploading` file, which the next
  start removes.
- `npm run check` exits 0. Deploy step: the API, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 62)". Needs the API deploy, the owner's.

- **A book from Project Gutenberg goes through `importBook`** with `source: "gutenberg"`, its id and what the catalog
  knows of it (title, author, subjects) for a file whose own details can't be read. The copy in the catalog is gone, and
  the route sends the book `importBook` answers with.
- **`importBook` did not yet do what the brief says it did.** It gave the file its own name before reading it, so a kill
  in between left a file no row named. It now reads the `.uploading` file, and marks the file with `.adding` from the
  rename until the row is in. The next start removes a marked file that has no row. Uploads and inbox files get the same.
- **A kill in that last moment leaves the file under its own name with its marker,** not an `.uploading` file. The start
  removes both.
- **Tests:** the row, the cover and the three refusals passed before and after, unchanged. A test kills a real process
  while it waits for its row; it failed before the change, and without the marker.
- The checked conversion model covers the two changed files but none of its steps changed. It was run again and synced.
