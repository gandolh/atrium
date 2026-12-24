# Brief 88: The MusicBrainz pause counts from the last request let through

**Depends on:** none.

**Builder:** Sonnet: one small class and its two tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 after `npm run check` failed once in the build of briefs 67 and 57, on a test neither of them touches.
The code was read that day and the failure was not reproduced. Line numbers are from that day.

## Context

Look up asks MusicBrainz at most once a second. `RateGate.take()` in
`apps/api/src/features/lookup/lookup-http.ts:63-68` keeps that pause, and two things are wrong around it.

1. **The pause is counted from the planned moment, not from the real one.** `take()` reads the clock, plans the caller
   for `max(now, nextAt)`, and sets `nextAt` one second after that plan. A timer never fires early, but on a busy
   machine it fires late. A caller planned for second 1 that is let through at 1.09 is followed by the next caller at
   2.00, which is 0.91 seconds later. The class's own comment says it spaces request starts a second apart.
2. **Two tests measure a real second.** `apps/api/test/lookup.test.ts:269-272`, in "asks again without the official
   filter when it finds nothing", compares `performance.now()` of two requests and wants at least 990 ms. The test after
   it does the same at `:284`. Under load the first measured 908 ms and the whole check failed. Run alone the file
   passed three times out of three. The test above them, "spaces request starts a second apart, concurrent callers
   included" (`:167-182`), already tries the gate with a clock of its own, but that clock's `sleep` returns at once and
   never late, so it can't see the first point.

## Decisions

All settled. None is open.

- **The gate lets one caller through at a time, and counts from the moment it did.** Callers wait in the order they
  came. Each one reads the clock after the caller before it was let through, sleeps for what is left of the interval,
  reads the clock again, and sleeps again if the time isn't up. `nextAt` is the clock at that moment plus the interval.
- **A caller after a quiet spell doesn't wait,** as today.
- **A sleep that fails lets the next caller go on.** The line of callers never stops for good.
- **The clock stays `performance.now()`,** as the comment at `:48` says, and `Clock` keeps its two functions.
- **No test in this file measures real time.** Both 990 ms comparisons go. In their place each test checks that the
  second request was made and that the gate was asked once for each: `musicBrainzGate` is exported, so a test can count
  its `take()` calls around the search.
- **The gate's own test gets a clock that can be late.** Its `sleep` moves the clock forward by the time asked for,
  plus a lateness the test sets. The test records the clock at each moment a caller is let through and wants every two
  neighbours at least the interval apart: for three callers at once, for a timer that is 90 ms late, and for a `sleep`
  that returns early once.

## Files you OWN

- `apps/api/src/features/lookup/lookup-http.ts`: `RateGate` only
- `apps/api/test/lookup.test.ts`: the three tests named above
- `corpus/`: the log and this brief's outcome

## Files you must NOT touch

- `apps/api/src/features/lookup/musicbrainz.service.ts` beyond what a test needs to count the calls
- `TtlCache` and the timeouts in `lookup-http.ts`

## What to do

1. Write the gate's test with the late clock first and see it fail on today's gate.
2. Change `take()`. Break the new rule once (count from the plan again) and see the test fail.
3. Replace the two 990 ms comparisons. Search the API's tests for another comparison of real time and list what you
   find in the outcome; change only this file.
4. Run `apps/api/test/lookup.test.ts` twenty times in a row, with the other API tests running beside it for five of
   them.

## Acceptance

- With a clock whose timers are 90 ms late, every two callers are let through at least one second apart.
- Three callers at once are let through in the order they came. A caller after a quiet spell doesn't wait.
- `lookup.test.ts` compares no real time, and passes twenty times in a row, five of them beside the other API tests.
- `npm run check` exits 0. Deploy step: the API, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 88)". Needs the API deploy, the owner's.

- **The gate lets one caller through at a time and counts from that moment.** Callers wait in the order they came, and one
  whose sleep ended early sleeps again. When a sleep fails, only its own caller gets the error.
- **The gate's tests have a clock whose sleeps can be late or early.** Nothing in them waits. On the gate before, with a
  timer 90 ms late, the second and the third caller were 910 ms apart. The case with an early sleep and the one with a
  failing sleep failed there too. Each rule was broken once, and a test failed for each.
- **The two comparisons with 990 ms are gone.** One test counts how often the gate is asked. The other holds both searches
  at the gate and sees that nothing was sent before it let them through.
- `lookup.test.ts` passed twenty times in a row, five of them with the other API tests beside it.
- **Other API tests that compare real time, not changed:**
  - `jukebox.test.ts`, "the long-poll answers within a second of a command, and empty once wait runs out": under 1,000 ms,
    and between 4,500 and 10,000 ms, both with `Date.now()`. A machine clock that is set while it runs can fail it too.
  - `write-races.test.ts`, two tests: under 5 seconds, with `performance.now()`.
  - `reading-place.test.ts`: a time that the server stamped is within a minute of `Date.now()`.
