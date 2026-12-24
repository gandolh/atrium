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

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 93)". Web only: nothing under `apps/api/` changed. The owner deploys
the web app.

- **The three repairs are in.** `useLibraryList` hands `refreshOfflineSnapshots` a list only when it came while Home is
  on the screen: it remembers, for each profile and order, when the list it first saw came (`dataUpdatedAt`), and
  compares for "another time", not "a later time", so a clock that is set back changes nothing. `flush` and
  `sendPendingPlace` call `refreshList()` between the answer and `markLocalProgressSynced`. `markLocalProgressSynced`
  takes the server's place only while the page is still to be sent.
- **The first replay passes without `test.fail()`,** and holds every list back while the pages are turned. With the
  second repair the reader's own write asks for a new list, so the list Home keeps is no longer old by itself, and the
  replay would pass with the first repair taken out.
- **The answer that is taken twice could be made to fail, but not on the code as it was.** There the list Home kept was
  written over the record first, with a new time, and the late answer was for no page the record knew. With the first
  two repairs in, and every list held back, the spec failed at the rule: the phone held page 1 where the answer it took
  first had given it page 5. The opening sends first and its answer is held back, a page is read elsewhere, Home sends
  second. The other order (Home first) can't fail: every opening writes its own place 1.2 s later, as a new page turn.
- **The list spec has two places that wait.** Home sends one after the other, so a list from before can arrive between
  the two answers. With one place Home's own flush already asked for a new list right after the mark. The spec failed on
  the code as it was and with the first repair alone, at "the list from before changes nothing".
- **One more spec, for the reader's own write:** Home, drawn without a network, shows how far the page is that was just
  sent. It failed until `flush` asked for the list.
- **Each repair was broken once in a scratch copy, and a spec caught it:** the kept list handed over again (the first
  replay, page 1 for page 3), no new list in `sendPendingPlace` (the list spec), none in `flush` (the Home spec), every
  answer taken (the answer-twice spec). One break has no spec: asking for the list after the mark and not before it.
  A list would have to land inside the one transaction that marks.
- **`refreshList()` after the loop in `doFlushPendingProgress` is gone.** Every place that was sent has asked by then.
- **A cost:** the reader keeps a list too, so every page turn that is sent now asks for one.
- **A hole that stays, outside what the model walks:** `invalidateQueries` drops a list on its way only when an earlier
  one is kept. Home's list in an order it hasn't shown yet, asked for while a place is being sent, can still arrive
  after the answer with the place from before. The next list corrects it. It is in `corpus/wiki/pwa.md` under Known
  edges and in the skill.
- **The model:** the four `today` configs have the fixed values (`Lists = "fresh, asked again"`,
  `Answers = "the first"`), and `today-list` now holds, in 328,232 states. `Reading.kept-list.cfg` is new: it has the
  old list and nothing else of before, and breaks `LastReadWins`, as `answer-twice` still does with every answer taken.
  `check-models.mjs sync verify-reading-place` and a `run` after it gave the recorded result for all fourteen configs.
  No action of the model changed. It drops a list only at an answer for the page the record holds, and the code at
  every answer, which adds no path.
- **Checks:** `npm run check` exits 0. `progress.replay.spec.ts` on a scratch server: five cases, exit 0, the second
  one the expected failure of brief 94. `reading-place.spec.ts`, unchanged: all 27 cases passed at the end, and after
  each repair its nine cases on a page read without a network and on a book saved for offline reading.
- **Not run:** a replay of Home's first list in another order, a phone, and the image build, which is the owner's.

