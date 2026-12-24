# Brief 93: The list Home kept does not replace a page that was sent

**Depends on:** none. Brief 94 changes `use-progress-sync.ts` and `offline-store.ts` too: build them one after the
other, in either order.

**Builder:** Opus: the order of a list, a write and their answers, and a checked model to keep in step.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 by brief 81. Its model found the path, and its replay shows it on the real code. Paths are under
`apps/web/src/` unless they say otherwise.

## Context

You turn pages in a downloaded book. The place is sent, and the record in the browser is marked as sent. Back at Home,
`useLibraryList` (`lib/use-library.ts`) first draws the list that react-query kept, which has the place from before the
page turns, and its effect hands that list to `refreshOfflineSnapshots` (`lib/offline-store.ts`). That writes the old
place over the record, marked as sent. A new list corrects it a moment later, unless the network is gone by then. The
book then opens at the old place, on a device that sent the newer one itself.

- The model: `Reading.today-list.cfg` in `.claude/skills/verify-reading-place/` breaks `LastReadWins` in five steps.
- The replay: the first case of `apps/web/e2e/progress.replay.spec.ts`. A book read to page 3 with a network opens at
  page 1 once Home was drawn without one.
- The reader's own write never asks for a new list (`flush` in `lib/use-progress-sync.ts`). The two other senders do.

The model found one more path in the same code, which nobody has replayed. A place that is still to be sent goes
twice, once by Home and once by an opening. A page turned on another device arrives between the two. The second answer
has the newer place and is taken first. Then the first answer puts the older one back, because
`markLocalProgressSynced` takes the server's place from every answer for that page turn (`Reading.answer-twice.cfg`).

## Decisions

All settled. None is open. `Reading.fixed.cfg` and `Reading.fixed-list.cfg` hold with the three of them.

- **`refreshOfflineSnapshots` is given a list only when it has just come from the server,** never the one that was
  kept. react-query keeps the same array when a new list says the same as the old one, so the effect can't hang on the
  array: it hangs on when the list came (`dataUpdatedAt`), for a list that was fetched since Home is on the screen.
- **A list that is on its way when a write of a place is answered is dropped and asked for again.** This alone is
  what the first decision lacks: `Reading.fresh-lists.cfg` breaks the rule with a list that was asked for before the
  write was answered and arrives after it. `refreshList()` does both (`invalidateQueries` cancels a fetch that is
  running). It is called where an answer is taken, before the record is marked: in `flush` and in `sendPendingPlace`.
  Home then also shows the new place.
- **An answer for a page turn is taken once.** `markLocalProgressSynced` takes the server's place only when it finds
  the record still to be sent. This is the path without a replay: write the spec first, and drop the point if it can't
  be made to fail. The outcome note says which.
- **Rejected: comparing the list's `lastReadAt` with a time kept in the record.** Two writes within one millisecond, or
  a server clock that is set back, make a newer place look older.
- **Rejected: only correcting the kept list when a write is answered.** A second list in another order stays old.

## Files you OWN

- `lib/use-library.ts` (the effect in `useLibraryList`), `lib/use-progress-sync.ts` (where an answer is taken),
  `lib/offline-store.ts` (`markLocalProgressSynced`)
- `apps/web/e2e/progress.replay.spec.ts`, and new cases beside it
- `.claude/skills/verify-reading-place/`: "When a finding is fixed" in its `SKILL.md`
- `corpus/wiki/pwa.md`, "Which place wins"

## Files you must NOT touch

- `apps/api/`: it has all that this needs
- What `refreshOfflineSnapshots` does with a place that is still to be sent, and with a document's version

## What to do

1. The spec for the answer that is taken twice: one place sent by Home and by an opening, a page turned elsewhere
   between the two arrivals, the first answer held back until the second is taken.
2. A spec for the list that was asked for before a write was answered and is held back until after it.
3. The three repairs, one at a time, with `reading-place.spec.ts` and `progress.replay.spec.ts` after each.
4. The model's `today` configs take the fixed values, as its `SKILL.md` says, then
   `node vendor/house-style/bin/check-models.mjs sync verify-reading-place`.

## Acceptance

- The first case of `progress.replay.spec.ts` passes without `test.fail()`.
- A list that was asked for before a write was answered doesn't change the place here when it arrives after it.
- The answer that is taken twice has a spec that failed first, or the outcome says that it couldn't be made to fail.
- With a network, Home still takes a page that was turned on another device: every case of `reading-place.spec.ts`
  passes unchanged.
- `check-models.mjs run verify-reading-place` gives the recorded result for every config.
- `npm run check` exits 0. Deploy step: web only, the owner's.
