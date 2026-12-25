# Brief 96: A page is marked as sent by its count, not by the phone's clock

**Depends on:** none.

**Builder:** Opus: a page marked wrongly is never sent.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When the phone's clock is set back between two page turns, the answer to the first turn can mark the second one as
sent. If the second one then can't be sent, it is lost. This makes the mark go by the count of the page turn.

`markLocalProgressSynced` (`apps/web/src/lib/offline-store.ts:560-585`) sets `syncedAt` to the later of what the
record has and the time of the page that was answered (`:573`). A page counts as still to be sent while its
`updatedAt` is above `syncedAt` (`:595`). With the clock ten minutes back, the second page's `updatedAt` is below the
first one's, so the first answer covers it. The record has had the count of its page turn since brief 94 (`turn`,
`:34` and `:533`), and the mark doesn't use it. Read in the code, not run. The older todo about converted copies names
the same fault.

## Decisions

All settled. None is open.

- **`markLocalProgressSynced` also takes the page turn the page was kept with.** When the record and the answer both
  have a count and the counts differ, the record isn't changed at all. When they are the same, or one has none, it
  works as today.
- **In `flush` that is what `counted` resolves to** (`apps/web/src/lib/use-progress-sync.ts:185-189`), also on the way
  out, because it is the count the record has. In `sendPendingPlace` it is the `pageTurn` of the pending place
  (`:325`).
- **Stored data stays as it is:** no record is rewritten, and the browser database keeps its version.

## Files you OWN

- `apps/web/src/lib/offline-store.ts`, `apps/web/src/lib/use-progress-sync.ts`
- `apps/web/e2e/reading-place.spec.ts`
- `.claude/skills/verify-reading-place/model.json`, through the sync command only

## Files you must NOT touch

- `apps/api`

## What to do

1. Write the browser spec first and see it fail: hold the first turn's answer back, set the clock back with
   `turnPhoneClockBack` (`apps/web/e2e/devices.ts:91`), turn a second page whose write is refused, let the first
   answer go. The second page must still be sent once the network is back.
2. Make the change.
3. Run `node vendor/house-style/bin/check-models.mjs run verify-reading-place`, then the same with `sync`. Without the
   sync the gate fails, because both files are covered by that model.

## Acceptance

- The new spec fails on the old code and passes on the new.
- `apps/web/e2e/reading-place.spec.ts` and `apps/web/e2e/progress.replay.spec.ts` pass otherwise unchanged, with one
  worker.
- In a browser with invented books, the places of the books the spec doesn't open are the same before and after.
- The model run holds, and `npm run check` exits 0.
