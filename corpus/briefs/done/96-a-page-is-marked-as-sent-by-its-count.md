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

## Outcome (2026-12-25)

Built in the commit whose subject ends in "(brief 96)". Web only, nothing new on the screen, no stored record is
rewritten. The owner deploys the web app.

- **The fault is real.** Four steps in a browser: page 2 is sent and its answer held back, the clock goes ten minutes
  back, page 3 is refused, the answer comes. On the code as it was page 3 was marked as sent and never went.
- **`markLocalProgressSynced` takes the page turn too** and leaves the record alone when both have a count and the
  counts differ. In `flush` that is what `counted` resolves to, in `sendPendingPlace` the place's own `pageTurn`.
- **Three cases in `reading-place.spec.ts`, one for each way the earlier page goes:** by the reader, by an opening that
  sends the page that waited, and on the way out before the browser holds a count back. All three failed first.
- **The third needed a clock that was ahead.** A page that leaves without a count is ordered by time on the server. With
  a clock that is set back to before the server's time, the server then refuses the next page though the phone sends it.
  That is outside this brief and stands under Known edges in `corpus/wiki/pwa.md`.
- **A fourth case holds the other half of the rule:** a place kept by an app from before the count is sent and marked
  by the times. It passed on the code as it was.
- **Each rule was broken once in a scratch copy, and a case caught it:** the line that compares the counts taken out
  (all three), `flush` passing no count (the reader and the way out), `flush` passing the count held back in place of
  the kept one (the way out), `sendPendingPlace` passing none (the opening), a record without a count left alone (the
  fourth case).
- **Stored places:** four invented books in a browser profile of their own, one of them still to be sent, were read
  with the code from before. After a walk of a fifth book with this code their records in the browser and their rows on
  the server were the same, field by field. The browser database keeps its version.
- **The model** has always marked by the page turn, so it needed no change: all fifteen configs gave the recorded result
  in a `run`, then `sync`. One sentence of its `SKILL.md` said the clock could do this, and is in the past tense now.
- **One case is red now and then, on the code from before too.** "leaves the first page turn of a later visit to be
  taken" in `progress.replay.spec.ts` failed 5 of 8 runs without this change and 3 of 5 with it. An older list that is
  being handed over is written over a page that was sent a moment before. It is another fault, traced and left:
  [the todo](../../todos/a-list-that-is-being-handed-over-replaces-a-page-just-sent.md).
- **Checks:** `reading-place.spec.ts` (31), `downloaded-document.spec.ts` (25) and `document-place.spec.ts` (47) pass
  with one worker, and 14 of the 15 of `progress.replay.spec.ts`, the fifteenth being the case above. The full `npm run
  check` runs once for this run of briefs, after the last one that is built.
- **Not run:** a phone, and the image build.
