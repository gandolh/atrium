# Brief 98: Both formats of a book show the page you just read, also without a network

**Depends on:** 97 (same file).

**Builder:** Opus: a wrong row is what the next opening goes by.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A book with a converted copy shows the later of its two places in Home's list. After a page turn, the list the browser
keeps is corrected for one of the two only. Without a network the book can then show an older place.

`takeIntoLists` (`apps/web/src/lib/use-progress-sync.ts:115-127`) replaces the row with the answer's id (`:121-122`).
The server's list has no row for the copy. It puts the later of the two places on the original's row
(`apps/api/src/features/library/service.ts:147-158`). So an answer for the copy changes no row, and an answer for the
original can put its older place over the copy's. With a network Home asks for the list again, so it shows only
without one. Read in the code, not run.

## Decisions

All settled. None is open.

- **An answer for a copy** (`convertedFrom` is set) goes onto the original's row: progress, locator and `lastReadAt`,
  when its `lastReadAt` is later than the row's. The rest of that row stays.
- **An answer for an original with a copy** replaces the row, but the row keeps its own progress, locator and
  `lastReadAt` when those are later than the answer's.
- **A book without a pair** works as today.
- **The rule is the server's own,** so the kept list says what the next one from the server will say.
- **Stored data stays as it is:** this is the list in memory, not a record.

## Files you OWN

- `apps/web/src/lib/use-progress-sync.ts` (`takeIntoLists`), `apps/web/e2e/reading-place.spec.ts`
- `.claude/skills/verify-reading-place/model.json`, through the sync command only

## Files you must NOT touch

- `apps/api/src/features/library/service.ts`, `apps/web/src/lib/offline-store.ts`

## What to do

1. Force it in a spec: open Home, read on in the copy, let the write be answered, cut the network before Home asks
   again, and read the place on the book's row. If you can't make it show the old place, stop, write why, and repair
   nothing.
2. The same for the original after the copy was read last.
3. Make the change. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- Both cases fail on the old code and pass on the new.
- After the network is back, the row from the server equals the row that was shown without it.
- The other specs in `apps/web/e2e/reading-place.spec.ts` pass unchanged, with one worker.
- The model run holds, and `npm run check` exits 0.
