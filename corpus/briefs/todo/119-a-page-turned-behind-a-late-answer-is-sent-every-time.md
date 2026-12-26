# Brief 119: A page turned while the answer for the one before is on its way is sent every time

**Depends on:** 112 (same spec file).

**Builder:** Opus: a fault that shows in one run of nine has to be shown before anything is changed.

**Before you start:** run `brief-board guide`.

Filed 2026-12-26 from what the checks of briefs 102 to 105 and 112 saw. Line numbers are from that day.

## Context

`apps/web/e2e/reading-place.spec.ts` has three cases under "a page turned after the phone's clock was set back, while
the answer for the one before is on its way". Each is named "is still sent when its own write was refused and the one
before went …", with one of three ways. A reader turns to page 2, whose answer is held back. The phone's clock goes
back ten minutes, the network refuses, the reader turns to page 3, the held answer arrives, and the network comes
back. Page 3 must reach the server.

Run alone, the three cases failed in 1 of 18 runs before brief 102 and in 2 of 18 after brief 105. In three runs of
the whole file one of them failed twice. Each time the message was "page 3 is sent", expected "3", received "2": the server still had page 2
when the poll gave up.

The machine's clock stepped by about 25 seconds several times during those runs, and the first guess was that the
test measures the machine. That guess doesn't hold by the code. For pages of one browser the server compares the count
of page turns and no times (`upsertProfileProgress` in `apps/api/src/db/profiles-store.ts:145`), and where it does go
by the times the case puts the phone an hour ahead. So this can be a page that the reader loses.

Not known: which of the three ways failed, whether page 3 arrives later or never, and whether the browser still holds
it as unsent.

## Decisions

All settled. None is open.

- **The fault is shown before anything changes.** Each of the three cases runs alone, many times, with what the phone
  sent, what the server answered and what the browser holds as unsent written down for a run that fails.
- **If it doesn't show in 200 runs of each case,** on a machine that is busy and on one that isn't, the brief stops
  there. The outcome says what was tried, and nothing is changed.
- **If the test is wrong and the reader is right,** the test is mended and stays as strict: page 3 still has to reach
  the server, and the outcome names what the test took for a failure. `stopped-clock.ts` from brief 112 is there for a
  limit of the reader's page.
- **If the reader loses the page,** [the checked model](../../../.claude/skills/verify-reading-place/SKILL.md) gets
  the path first and has to fail on it. Then the reader is mended, in the browser or on the server, wherever the path
  ends.
- **Stored places stay as they are.** No migration, and a browser with places from before the change sends them as it
  would have.
- **Nothing a person sees changes,** but the page they come back to.

## Files you OWN

- `apps/web/e2e/reading-place.spec.ts`, for these three cases and a new one for the path
- `apps/web/src/lib/use-progress-sync.ts` and what it calls to keep and send a place
- `apps/api/src/db/profiles-store.ts` (`upsertProfileProgress`) with its tests, if the path ends on the server
- `.claude/skills/verify-reading-place/`
- `corpus/wiki/` pages that describe the reading place, `corpus/log.md`

## Files you must NOT touch

- `apps/web/e2e/devices.ts` beyond a helper that only reads what the browser holds
- The other cases of `reading-place.spec.ts`

## What to do

1. Run each of the three cases alone 50 times and count. Take the trace of a failing run: every `progress` request
   with its body and answer in order, and the browser's kept place for the book at the end.
2. Say which of the endings in Decisions it is, with the trace as the reason.
3. For a lost page: the model first, then a test that fails every time and not one time in nine, then the repair.
4. Run the three cases 200 times each after the change.

## Acceptance

- The outcome has the counts of step 1 for each case and the trace of one failing run, or says that none failed in
  200 runs of each.
- For a lost page: the model fails on the path before the repair and passes after it, a new test fails every time
  without the repair, and the three cases pass 200 of 200 each.
- For a test that was wrong: the outcome names what it measured, and the three cases pass 200 of 200 each.
- `npm run check` exits 0. Deploy step for a repair in the reader or the server: `all`, the owner's. None for a change
  of tests alone.
