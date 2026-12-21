# Brief 48: The jukebox long-poll test stops timing the laptop

**Depends on:** nothing.

**Builder:** Sonnet: one bound in one test, and its message.

**Before you start:** run `brief-board guide`.

Filed 2026-12-20 from the todo [jukebox-long-poll-test-flakes-under-load](../../todos/jukebox-long-poll-test-flakes-under-load.md).

## Context

`apps/api/test/jukebox.test.ts:207`, "the long-poll answers within a second of a command, and empty once wait runs
out", ends by asking for an empty page with `wait=5` and asserting `waited >= 4500 && waited < 7000` (line 237). On
2026-12-15 brief 47's full `npm run check` failed once on it, `waited 7744 ms`, while two other builds shared the
laptop. The file passed alone (29 of 29) and the second full run passed.

The server's own timer decides when the empty page goes out (`pollCommands` in
`apps/api/src/features/jukebox/service.ts`). The lower bound proves the server held the poll for the `wait` it was
given. The upper bound only proves the laptop wasn't busy. What it should still catch is a server that waits longer
than asked: `wait` is clamped to `JUKEBOX_MAX_WAIT_SECONDS` (20, `packages/shared/src/jukebox.ts:19`), so a server
that ignored `wait=5` and used the maximum would answer after about 20 s.

## Decisions

All settled. None is open.

- **Keep the wall clock; move only the upper bound, to 10,000 ms** (twice the `wait`). A busy laptop stays under it;
  a server that waits the 20 s maximum still fails. A fake clock was the other way out: rejected, because the poll
  runs through `app.inject` and the store's own timers, and faking them would test the fake more than the route.
- **The lower bound (4,500 ms) stays.** It is the half that checks the server.
- **The first half of the test (`elapsed < 1000` after the command) stays.** It is what the test is named for and has
  never failed.
- **The assertion message names both bounds**, so a failure says which side it missed: for example
  `waited ${waited} ms, expected 4500 to 10000`.

## What to do

1. Line 237: the upper bound to 10,000 ms, the message as above. A named constant beside the test if the file already
   names its timings that way; otherwise the literal.
2. Run the file alone:
   `npm exec -w @ebook-reader/api -- node --import tsx --import ./test/setup.ts --test test/jukebox.test.ts`.
3. Run `npm run check` once at the end.

## Files you OWN

- `apps/api/test/jukebox.test.ts`, the one test
- `corpus/wiki/status.md` if it counts tests, `corpus/log.md`

## Files you must NOT touch

- The jukebox server code and the shared schema
- Every other test

## Acceptance

- The diff changes only the upper bound and the message of line 237.
- The jukebox file passes alone, with the same count as before (29).
- `npm run check` exits 0 with the same test counts as brief 47's outcome (API 216).
- `bash corpus/lint.sh` is clean.
- The outcome names no owner step: a test-only change has nothing to deploy.

## Outcome (2026-12-20)

Built in 9df3a4e, as written. Line 237 now reads `assert.ok(waited >= 4500 && waited < 10000, \`waited ${waited} ms, expected 4500 to 10000\`)`. The file names no other timing as a constant beside its tests, so the bound stays a literal. The diff is that one line.

- **The file alone:** 29 of 29 pass.
- **The gate:** `npm run check` exit 0 with typeset 647, API 216 (214 pass, 2 skipped, as before) and web 18, the counts of brief 47's outcome. The long-poll test took 5.3 s in the full run.
- **Where it ran:** a fresh cloud checkout on Node 26.15.0. Its first full run failed `check:conventions` only because the clone had no `.env` (knip could not load `apps/web/vite.config.ts` without `VITE_API_URL`). With `.env.example` copied to `.env`, the second run passed every step. brief-board was not available there.

**Checks run:** the jukebox file alone, `npm run check` exit 0, `bash corpus/lint.sh`. **Owner steps:** none. Nothing to deploy for a test-only change.
