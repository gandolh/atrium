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

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 81)". No product code changed, and nothing is deployed.

- **The skill is `.claude/skills/verify-reading-place/`:** `Reading.tla`, thirteen configs, `model.json` and a
  `SKILL.md` with the three rules as they stand above. `check-models.mjs run verify-reading-place` gives the recorded
  result for every config in about half a minute. Eight of them break a rule.
- **Suspicion 1 is a bug.** Briefs 68 and 87 did not close it: 87 left `refreshOfflineSnapshots` to this brief, and
  `flush` never asks for a new list. `Reading.today-list.cfg` breaks `LastReadWins` in five steps, and the first case
  of `apps/web/e2e/progress.replay.spec.ts` shows it: a downloaded book read to page 3 with a network opens at page 1
  once Home was drawn without one. [Brief 93](../done/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md).
- **Suspicion 2 is a bug.** Brief 68 sends `readAt` with a place that waited, and brief 87 keeps it off a page turned
  with a network, so that a phone whose clock is behind doesn't lose it. Such a write still counts as read when it
  arrives. `Reading.today-turns.cfg` breaks `LastReadWins` in five steps. `apps/api/test/progress.replay.test.ts` and
  the second case of the browser replay show it: the server keeps page 2 while the phone holds page 3 as sent.
  [Brief 94](../todo/94-the-page-turned-last-wins-when-its-write-arrives-first.md).
- **The model found a second path to the same harm.** The write of a page arrives after the next page was turned, and
  that next page goes later with the time it was read: the server refuses it and answers with the page before. The
  server replay shows it. It is why waiting for the write before it is only half a fix (`Reading.waits.cfg`), and
  brief 94 has both paths.
- **One more path has no replay, so it stays a suspicion:** an answer for one page turn that is taken twice
  (`Reading.answer-twice.cfg`). Brief 93 has it as a point that is dropped if it can't be made to fail.
- **Rules 2 and 3 hold today** (`Reading.today-kept.cfg`, `Reading.today-kept-turns.cfg`). Each has a config that
  breaks it when its guard is taken out.
- **A limit, not a finding:** a page turned on another device while a write without a time is on its way loses to that
  write (`Reading.slow-elsewhere.cfg`). The fixed configs assume that nobody does that.
- **The size.** Two devices, one book, one write that fails, one device that loses its network. Four places, the start
  included, where the list or the slow network is looked at alone, and three where both are in play: with four,
  today's code did not finish in 160 s there, and a run is cut off at 120 s.
- **The fixes are in the model:** `Reading.fixed.cfg`, `Reading.fixed-list.cfg` and `Reading.fixed-turns.cfg` hold with
  the decisions of briefs 93 and 94.
- **Not run:** a browser replay of the path where the later page is refused (its server half is replayed), and any
  replay of the answer that is taken twice.
