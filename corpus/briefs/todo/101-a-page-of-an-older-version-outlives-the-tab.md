# Brief 101: A page read in an older version of a document is kept when the tab closes

**Depends on:** 100 (same files).

**Builder:** Opus: it keeps a page that is lost today, beside places that must not change.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A page is normally kept in the browser until the server has it. One case isn't: you read a downloaded document without
a network, and the download was replaced by another version meanwhile. That page is only in memory, and closing the
tab loses it.

`putLocalProgress` refuses such a page (`apps/web/src/lib/offline-store.ts:516-519`), because the place under the
book's key belongs to the new copy. It then stays in the map `inMemory`
(`apps/web/src/lib/use-progress-sync.ts:66-68`), whose comment says that closing the tab loses it. Read in the code,
not run.

## Decisions

All settled. None is open.

- **The page gets a record of its own in the same store:** the book's key with the version behind it, and the same
  `id` and `turn`. `putServerPlace`, `placeIn` and `listOfflineBooks` look up a book by its own key, so none of them
  sees it, and the copy's place isn't touched.
- **No upgrade of the browser database,** because the store takes any key and an older tab could hold an upgrade up.
- **`listPendingProgress` returns it with its key.** Once it is answered, or the server says the book or version is
  gone, or the version isn't read any more, that record is deleted. It is never marked and never becomes the book's
  place.
- **Only a page with a version is kept this way.** One without stays in memory, as today.
- **Removing the download removes it too,** through the same index on `id` (`:344-346`).
- **Stored data stays as it is:** only new records, and only these are deleted.

## Files you OWN

- `apps/web/src/lib/offline-store.ts`, `apps/web/src/lib/use-progress-sync.ts`
- `apps/web/e2e/downloaded-document.spec.ts`
- `corpus/wiki/pwa.md`, "Which place wins", and the sync of `.claude/skills/verify-reading-place/model.json`

## Files you must NOT touch

- `apps/api`, `DB_VERSION`

## What to do

1. Force it in a spec: download a document, open it without a network, replace the copy from a second tab, turn a page
   in the first, close it, open Home with the network back. The server must have the page in its version. See it fail.
   If you can't, stop, write why, and repair nothing.
2. Add a spec that the new copy still opens at its own place without a network.
3. Make the change. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- Both specs pass, and the first was seen to fail.
- After the page is sent, the browser's store has the same records as before the page was turned, but for the
  browser's own count.
- `apps/web/e2e/document-place.spec.ts` passes unchanged.
- The model run holds, and `npm run check` exits 0.
