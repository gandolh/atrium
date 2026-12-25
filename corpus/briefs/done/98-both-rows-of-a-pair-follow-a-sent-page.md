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

## Outcome (2026-12-25)

Built in the commit whose subject ends in "(brief 98)". Web only, nothing new on the screen: the row's bar is right
where it was old. The owner deploys the web app.

- **The fault is real, and shows with a network too.** Read on in the copy and go Home without a network: the row had the
  original's page. And when a page of the original that waited is sent after Home has its list, it was put over the
  copy's later page, and stayed there until the next list, also with a network.
- **`rowAfter` in `use-progress-sync.ts` has the server's rule** for the one row a pair has in a list. The place in it is
  the one that was read later, whichever of the two was answered. A book without a pair takes the answer as before.
- **One corner goes past the Decisions' word "later": with the same time, the answer counts.** When the phone's clock is
  behind, the server keeps the time of the page before for a later page turn of the same browser, so the row and the
  answer have one time and two places. With "later" alone the row kept the older one, and the next list said otherwise.
- **Five cases in `reading-place.spec.ts`,** with real conversions, in both directions. Each compares the row with the
  one that the server's next list draws. Three failed first: the page just read in the copy, an earlier page of the
  original sent after the copy's, and two pages of the copy with the clock behind. Two passed before and hold the other
  side of the rule: the original read after the copy, and an earlier page of the copy sent after the original's.
- **Each rule was broken once in a scratch copy, and a case caught it:** the original's answer always taken, never
  taken, the copy's answer always taken, the same time counted for the row, and a copy that has no row.
- **Stored places:** the four invented books of brief 96, kept by the code from before the three briefs. After a walk of
  a fifth book their records in the browser and their rows on the server were the same, field by field.
- **The model** has one book and no pair, so no step of it changed: all fifteen configs gave the recorded result in a
  `run`, then `sync`.
- **One case of `document-place.spec.ts` failed once, and it is the machine's clock, not this change.** "A copy, two
  versions, and the server has the older version" expects page 5, read on the phone seconds after page 2 was read
  elsewhere. The system's journal has the clock 35 seconds behind for 15 seconds at the time of that run, so page 5 got
  the earlier time. The error text of the run is lost, so this is worked out, not read. Alone the case passed 10 times
  of 10. With the phone's clock put 35 seconds back between the two pages it fails 2 times of 2, and on the code from
  before this brief as well: page 2 is shown.
  [Brief 112](../todo/112-the-tests-no-longer-measure-the-machine.md) repairs the test, the numbers are in
  [the reading-place todo](../../todos/what-the-reading-place-and-lookup-pause-briefs-left.md).
- **Checks:** `reading-place.spec.ts` (40), `progress.replay.spec.ts` (15), `downloaded-document.spec.ts` (25) and
  `document-place.spec.ts` (47) pass whole with one worker, the last three unchanged. The full `npm run check` runs once
  for this run of briefs, after the last one that is built.
- **Not run:** a phone, and the image build.
