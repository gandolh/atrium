# Brief 112: The tests no longer fail because the machine is slow or its clock steps

**Depends on:** 101 (same spec files).

**Builder:** Opus: each test has to stay as strict as it is.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Some tests compare times taken from the machine's clock. That clock can step on this kind of machine, and a busy
machine is slow, so the tests can fail with nothing wrong. Three of them have. This changes the tests only, and none
gets weaker.

- `apps/web/e2e/writing-assist.spec.ts:198` and `:203` take a pause of 1500 ms with `Date.now()`. Failed once.
- `apps/api/test/note-pdf.test.ts:88-94` compares the sizes of two PDFs that carry the time they were made. Failed
  once by one byte.
- `apps/web/e2e/reading-place.spec.ts:413-417` and `apps/web/e2e/downloaded-document.spec.ts:78-90` allow a usual
  opening plus a fixed time. The first failed once on a busy machine.
- `apps/web/e2e/document-place.spec.ts:94-99` lets "read elsewhere" and "read here" be a moment apart, so a step of
  the clock can swap them.
- `apps/api/test/jukebox.test.ts:147`, `:372` and `:478` set a time one second past a limit with `Date.now()`.
- The same kind, not in the todos: `packages/typeset/test/macro.test.ts:199-202`,
  `apps/api/test/upload-cleanup.test.ts:30`, `apps/api/test/convert-status-write.test.ts:62`.

## Decisions

All settled. None is open.

- **A length of time is taken with `performance.now()`:** the writing spec, the macro test and the two waits. The
  numbers stay.
- **The two PDFs are made at one fixed time,** with the test runner's own clock as in
  `apps/api/test/catalog-refresh.test.ts:150`. Then their bytes are compared, not only their sizes. The limit of 1505
  stays.
- **The two openings are counted on the browser's clock,** which the test moves by hand as in
  `apps/web/e2e/downloaded-document.spec.ts:457-499`: not open 100 ms before the limit, open once it has passed. That
  is stricter than today.
- **In the table of `document-place.spec.ts`, "read elsewhere" is 60 minutes ago,** through `minutesAgo`
  (`apps/web/e2e/devices.ts:244`). What each row expects stays.
- **The jukebox times go five minutes back** where they mean "past the limit".
- **Left as they are:** `apps/api/test/write-races.test.ts`, which uses `performance.now()` with 5 seconds of room,
  and `apps/api/test/reading-place.test.ts:62-65`, which has a minute.

## Files you OWN

- The nine test files named in Context

## Files you must NOT touch

- Anything outside the test folders, and `apps/web/e2e/devices.ts`

## What to do

1. Change them one file at a time. For each, break the rule it holds in a scratch copy and see the test fail.
2. Run each browser spec three times with one worker, and once while the machine is kept busy.

## Acceptance

- Every changed test fails when its rule is broken. The outcome lists test, break and message.
- The browser specs pass three times of three, and once on a busy machine.
- A search for `Date.now()` in the nine files finds none that is used for a length of time.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 112)". Tests only, nothing to deploy.

- **As the Decisions say:** lengths of time are taken with `performance.now()` (the writing spec, the macro test, the two
  waits), the numbers are the same. The two PDFs are made at one fixed time, and their bytes are compared. "Read elsewhere"
  in the table of `document-place.spec.ts` is an hour ago. The jukebox's times lie five minutes past their limits.
- **The two openings are counted on the browser's clock,** moved by hand: the reader still waits 100 ms before its limit,
  and goes on once that has passed. Both files need the same steps, so they are in a new helper beside them,
  `apps/web/e2e/stopped-clock.ts`. The time of a usual opening isn't measured any more.
- **One test said three seconds and never held them.** When the server says nothing at all, a document opens its copy after
  two seconds. The three count when the server has answered and only the new version's file doesn't come. The test had room
  for both. There are two now, one for each limit.
- **The whole jukebox file runs at one fixed time,** which goes past the Decisions. A Player is online for 30 seconds after
  its bot was heard, and this machine's clock has been seen to step by 35. So every test that reports and then controls
  could fail.

What each changed test failed with when its rule was broken in a scratch copy:

| Test | Break | Message |
|---|---|---|
| `writing-assist`, "a written line becomes a text box after the pause" (both sizes) | the pause is 900 ms | expected >= 1500, received 1328 and 1343 |
| `note-pdf`, "carries no font" | a box with spaces counts as text | the same bytes: 51538 and 1453 |
| `reading-place`, "opens a pdf / an epub ... when the server is silent" | the reader waits 1.7 s | it still waits, 100 ms before the limit |
| the same two, and "when the server refuses" | it waits 3.5 s, and a refusal doesn't end the wait | it waits no longer than the limit |
| `downloaded-document`, "after two seconds when the server is silent" | it waits 1.7 s; it waits 3.5 s | the same two messages |
| `downloaded-document`, "after three seconds when only the new version's file doesn't come" | the file gets 0.7 s more; 2.5 s more | the same two messages |
| `document-place`, the table, "after reading without a network" | the browser's own place is ignored | expected "5", received "1" or "2" (6 of 8 rows, the other two expect the server's) |
| `document-place`, the table, "when it wasn't read" | the server's place is ignored | expected "2", received "1" (5 of 8 rows, the other three expect the start) |
| `jukebox`, "listed online until 30 seconds pass" and "an offline Player refuses control" | a Player is online for 50 minutes | values not equal (online stays true; no 409) |
| `jukebox`, "goes idle once the grace period passes" | the grace period is 100 times as long | values not equal (it still plays) |
| `macro`, "is stopped, and quickly" | the expansion takes 11 s | runaway expansion must fail fast |
| `upload-cleanup`, "a client that drops mid-upload leaves no file" | the part that came isn't removed | left behind: ....pdf.uploading |
| `convert-status-write`, both | a write that failed isn't logged | timed out waiting for the parked write; the parked reset was logged |

**And without a break, while the clock steps:**

- With the phone's clock 35 seconds behind, the old table of `document-place.spec.ts` failed in 4 of 5 rows, the new one in
  none.
- With a clock that steps 35 seconds forward and back every 300 ms, the old `jukebox`, `upload-cleanup` and
  `convert-status-write` files failed in at least one of two runs. The new ones passed three times of three.

- **Browser specs, one worker:** the changed cases three times (117 of 117) and once with eight cores kept busy (39 of 39).
  The four files whole, once: `reading-place` 54, `downloaded-document` 38, `document-place` 47, `writing-assist` 7. The
  machine restarted before the last file had ended, so that one ran whole again after it.
- **`Date.now()` in the nine files** is left where a point in time is meant: the jukebox's stored times and its fixed
  clock, and where a test stops the browser's clock. None is used for a length of time.
- **Checks:** the full `npm run check` exits 0 on the finished code, for the briefs 111, 113 and 112. Calibre is on this
  machine, so `convert-status-write` ran and wasn't skipped.
- **Not repaired:** "is still sent when its own write was refused and the one before went by the reader" in
  `reading-place.spec.ts` failed in 2 of 18 runs alone on 2026-12-26: page 3 isn't sent and the server keeps page 2. It
  isn't in this brief's list, and its cause isn't known. For one browser the server goes by the count of the page turn and
  not by the time, so a step of the server's clock alone doesn't explain it.
