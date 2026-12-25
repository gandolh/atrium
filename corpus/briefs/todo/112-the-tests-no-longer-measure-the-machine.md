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
