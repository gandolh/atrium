# Brief 100: A browser put back from a backup keeps the pages you turn

**Depends on:** 99.

**Builder:** Opus: a wrong rule here brings back an older page.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Each browser counts the pages it turns, and the server takes only a higher count from the same browser. When a
browser's data is put back from an older copy, its count is too low, and the server refuses its pages until it has
caught up. The second of two tabs on one book can lose one page the same way.

`upsertProfileProgress` (`apps/api/src/db/profiles-store.ts:135-168`) refuses a lower count from the row's own device,
whatever the times say. The answer (`apps/api/src/features/library/routes.ts:329-333`) is the book with the row's
place, and doesn't say why. `corpus/wiki/pwa.md:184-186` lists this as a known edge. Read in the code, not run.

## Decisions

All settled. None is open.

- **The answer to a progress write has one more field, optional:** the row's count, and only when the row is of the
  device that wrote. So no device learns another one's id. It is its own schema in
  `packages/shared/src/library-book.ts`, the book plus that field, and the web takes the field off before the row goes
  into a list.
- **The browser counts on only when all three hold:** the row's count is above the one it sent, its record still holds
  the page with the count it sent, and that page was read after the row's `lastReadAt`. The second keeps a slow
  earlier write from winning. The third keeps an old unsent page from a backup from replacing a newer one.
- **Then, in one transaction,** the browser's count goes above the row's, the record gets a new count, and the counts
  held back are dropped. The page is sent once more, with the time it was read. It never tries a third time.
- **An older API or web app goes on as today:** the field is missing or ignored.
- **Stored data stays as it is:** no migration, no row changed outside the write itself. The two columns are there
  already.

## Files you OWN

- `packages/shared/src/library-book.ts`, `apps/api/src/features/library/routes.ts` (the progress route),
  `apps/api/src/db/profiles-store.ts` (the columns that are read, `:24`)
- `apps/web/src/lib/library-api.ts` (`updateProgress`), `apps/web/src/lib/offline-store.ts`,
  `apps/web/src/lib/use-progress-sync.ts`
- `apps/api/test/reading-place.test.ts`, `apps/web/e2e/reading-place.spec.ts`
- `corpus/wiki/pwa.md` (the known edge), `.claude/skills/verify-reading-place/` (one line in `SKILL.md` that a
  restored browser isn't in the model, and the sync)

## Files you must NOT touch

- The rule in `upsertProfileProgress`, and the migrations

## What to do

1. Force it in a spec: save the browser's places, turn five pages, put the saved places back, turn a page, reload. The
   server must have that page. See it fail. If you can't, stop and write why.
2. Add a spec with an old unsent page in the restored data: the server's newer page must stay.
3. Add a spec with two tabs on one book, each turning and leaving.
4. Write the API test for the field: there for the same device, absent for another device and for a row without a
   count.
5. Make the change. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- The three specs and the API test pass, and the first spec was seen to fail before the change.
- `apps/api/test/progress.replay.test.ts` and `apps/web/e2e/progress.replay.spec.ts` pass unchanged.
- On a throwaway database the rows of other books and profiles are the same before and after.
- The model run holds, and `npm run check` exits 0.
