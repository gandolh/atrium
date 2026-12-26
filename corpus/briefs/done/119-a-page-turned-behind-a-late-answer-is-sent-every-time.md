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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 119)". **The reader kept the page back**, so the reader is mended, in the
browser. One of the three cases also measured the server's clock, so that one is mended as a test. The deploy (`all`) is
the owner's.

**What happened.** Home sends the unsent page when it is drawn. In these cases the network still refuses then, and
comes back milliseconds later. `flushPendingProgress` had one run at a time, and gave `online` the run that was under
way. That run failed for the network from before, and nothing set off another. Page 3 wasn't lost: the browser held it
as unsent, and it went at the next drawing of Home or opening of the book. Until then another device opened at page 2.

**The counts before the repair**, each case alone, one worker:

| The one before went | Failed |
|---|---|
| by the reader | 10 of 50 |
| when the book opened | 0 of 50 |
| on the way out, before the browser held a count back | 0 of 50 |

In each of the 10 failed runs nothing was sent between `online` and the opening of the book 34 seconds later. In each of
the 40 others exactly one more try went after `online`. Only the first of the
three can meet it: there Home's try goes 1 to 14 ms before the network is back. The other two load the book by its address,
so Home is drawn for the first time in that page, and its try goes 14 to 65 ms after.

**The machine's clock isn't it:** 4 of the 10 failed runs had a step of 2.7 s in them, 6 had none. 8 of the 40 others had
one, one of them by 40 s back and forth.

**One failed run**, in seconds from Home's try:

| | |
|---|---|
| -3.01 | page 2 is sent as page turn 10. The server takes it, and its answer is held back |
| -0.96 | the clock is ten minutes back, the network refuses: page 3 is sent as page turn 19 and refused |
| -0.15 | the answer for page 2 arrives. The browser still holds page 3 as unsent |
| 0.000 | Home is drawn and sends page 3, turn 19, with the time it was read |
| +0.003 | the network works again, and the browser says `online` |
| +0.005 | Home's try is refused, for the network from before |
| +1.02 | the list of books, asked for again, comes. It says what the kept one says |
| +36.7 | the server has page 2. The browser holds page 3, turn 19, read at 18:58:50.191 and sent up to 18:58:50.190 |
| +36.8 | the book is opened, page 3 is sent, and the server takes it |

**The model first.** `verify-reading-place` had Home send at any moment, so it couldn't show this. It has the runs of
`flushPendingProgress` now, what sets one off, and a fourth rule: Home with a network leaves no place unsent
(`HomeSendsWhatIsUnsent`). `Reading.call-dropped.cfg` breaks it in 8 steps, and they are the path above.
`Reading.today-calls.cfg` holds with all four rules, in 100,300 states.

**The repair** (`oneAtATime` in `use-progress-sync.ts`): a call that comes while a run is under way sets one more off after
it, however many calls come. It finds only what is still unsent, so no page goes twice. The pages in memory and beside a
copy's place had the same fault in `sendTheRest`, and go by the same rule. Stored places and what goes to the server are as
they were.

**Three new cases** in `reading-place.spec.ts`, which hold Home's try back and refuse it only once the network is back:

| Case | Before the repair | With one part of it taken out |
|---|---|---|
| is sent once more when the network comes back before that try has failed | failed 10 of 10 | fails without it in `flushPendingProgress` |
| is sent after a try for the page before it, which Home began and which fails | failed 10 of 10 | the same |
| is sent once more from the open book, when the browser couldn't keep it | failed 10 of 10 | fails without it in `sendTheRest` |

After it all three passed 10 of 10. The first and the third fail too when more than one run goes at a time.

**The third case measured the server's clock.** In the 53rd of its runs after the repair it failed, with the same message
and for another reason. This machine's clock stood 41 seconds back for 15 seconds, and page 3 arrived in them. The page
before it had gone without a count, so the server went by the times. It takes no time after its own now, so page 3 counted
as read 39 seconds before page 2, and was refused. In that case the server hears now that the pages before were read ten
and five minutes ago (`hearMinutesAgo` in the spec), and so it does in the third new case, whose page has no count either.

- With a server whose clock goes 40 seconds back and forth every 2.5 seconds, those two cases failed 4 times of 16 as they
  were, and passed 16 of 16 as they are.
- They stay as strict: with the rule taken out that an answer marks only the page turn it is for, all three cases of this
  brief fail with "page 3 is sent", expected "3", received "2".

**After the repair** the three cases of this brief each passed 200 of 200, the third with the mended test.

**Checks:** `reading-place.spec.ts` whole (57), `progress.replay.spec.ts` (15), `downloaded-document.spec.ts` (38) and
`document-place.spec.ts` (47) pass with one worker on the finished code. The full `npm run check` exits 0. Not run: the
other browser specs, and an image build.

**Left as they are:**

- **A server whose clock is set back** can refuse a page that goes by the times: one without a count, or one from another
  device. While its clock is behind, each time it stamps is wrong, so no comparison of times keeps the first rule. What it
  should do then is a decision nobody has made.
- **A try that fails while the browser has a network,** such as a server that is away for a second. The
  browser says no `online` then, and when the list that comes next is the same as the kept one, the place waits for the
  next drawing of Home, opening of the book or `online`.
