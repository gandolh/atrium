# Brief 81: A checked model of the reading place kept offline

**Depends on:** 66 and 68, which change how the place is sent, and 86 and 87, which repair how it is kept. The model
describes the code after them.

**Builder:** Opus: it reads code where the order of steps matters, writes a model of it and judges what a broken rule
costs.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55, which had four places to read against the three conditions of the house-style skill's
`references/state-machines.md`. This is the one that meets them. Nothing below was run. Line numbers are from that day.

## Context

A downloaded book keeps your place on the device and sends it to the server when it can.

1. **Steps can come in more than one order.** Two page turns are two requests. The list of books, the flush of what
   wasn't sent and the reader all write the same record.
2. **A wrong state costs something.** You are back on a page you read days ago, on every device, and the right place is
   written over.
3. **The tests run one order.** `apps/web/e2e/progress.spec.ts` walks through one device with a server that answers.

## Decisions

All settled. None is open.

- **One skill, `verify-reading-place`,** beside `verify-notes` and `verify-conversions`, in the same shape.
- **"Suspected" means read, not run.** It is a bug once TLC finds the path and a test replays it on the real code.
- **No product code changes.** Each bug gets its own brief, with a fix that the model has passed.

## The rules it must keep

1. The place you read last wins, on the server and on every device that has been online since.
2. A place that was never sent is not replaced by one from the server that was read earlier.
3. A record that is marked as sent holds what was sent.

## Read first

- `apps/web/src/lib/use-progress-sync.ts`: `useProgressSync` (`flush`), `flushPendingProgress`
- `apps/web/src/lib/offline-store.ts`: `putLocalProgress`, `markLocalProgressSynced`, `refreshOfflineSnapshots`,
  `listPendingProgress`
- `apps/web/src/lib/use-library.ts:196`, and `use-hydrate-book.ts`: `openFromOfflineStore`
- `apps/api/src/db/profiles-store.ts`: `upsertProfileProgress`

## Suspected

1. **`refreshOfflineSnapshots` writes an old place over a newer one.** You read a downloaded book to page 20, and the
   place is sent and marked as sent. You go back to the library, which first draws the list it kept in memory for up to
   five minutes, with page 5. That list is written over the record. A new list corrects it a moment later, unless the
   network is gone by then. The book then opens on page 5.
2. **Two page turns on a slow network arrive the other way round.** `flush` doesn't wait for the request before it, and
   the server keeps what comes last. If brief 68's `readAt` goes only with the offline flush, this stays open: a write
   without it "works as today".

## Files you OWN

- `.claude/skills/verify-reading-place/`
- Its replays: `apps/api/test/progress.replay.test.ts`, `apps/web/e2e/progress.replay.spec.ts`
- `corpus/`

## Files you must NOT touch

- Product code, and the tests that are there already

## What to do

1. Read `.claude/skills/verify-notes/` for the shape, then the files above as they are after 66 and 68.
2. Write the model: two devices, one book, three places, one request that fails, one device that goes offline.
3. Replay what breaks, put the fix in the model, and file a brief for it.
4. `node vendor/house-style/bin/check-models.mjs sync verify-reading-place`.

## Acceptance

- `check-models.mjs run` gives the recorded result for every config, and at least one breaks a rule.
- Both suspicions have an answer: a replay and a brief, or the reason it can't happen.
- `npm run check` exits 0. `git diff` shows no change to product code.
