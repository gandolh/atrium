# Brief 120: A list that is being handed over never replaces a page that was just sent

**Depends on:** none.

**Builder:** Opus: it decides which page a book opens at, in code that a checked model covers.

**Before you start:** run `brief-board guide`.

Filed 2026-12-27 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A page is read on without a network. Back at Home with one, the page is sent and the server has it, but the browser
can write an older page over it. If the network goes before Home has another list, the book opens at the older page.

`refreshOfflineSnapshots` (`apps/web/src/lib/offline-store.ts:422-490`) is given a list from the server and uses two
transactions: the copies' details first, then the places. A page that is still to be sent is left alone, and that is
asked in the second one (line 466). When the answer for the page is taken between the two, the page counts as sent by
then, and the list from before writes its older place over it.

`takeIntoLists` (`apps/web/src/lib/use-progress-sync.ts:166-178`) runs before an answer marks its page as sent. It
drops a list that is on its way, and it puts the answer's place into every list that is kept. This list has come
already, so nothing drops it, and the copy that was handed over is not the one that is corrected.

Seen by the builder of brief 96 on 2026-12-25: "leaves the first page turn of a later visit to be taken"
(`apps/web/e2e/progress.replay.spec.ts:377`) failed in 5 of 8 runs on the code from before that brief and in 3 of 5
with it, each with page 3 as sent in place of 4. The checked model of the reading place takes a list in one step
(`TakeList` in `.claude/skills/verify-reading-place/Reading.tla:238`), so it can't find this.

## Decisions

All settled. None is open.

- **The places are written from the list as it is when their transaction starts, and not as it was when it was handed
  over.** `useLibraryList` (`apps/web/src/lib/use-library.ts:223-228`) hands over a function that reads the kept list
  of its profile and order, and `refreshOfflineSnapshots` calls it in the same tick in which the second transaction is
  made.
- **That closes both orders.** The browser runs two writing transactions on one store in the order they were made. If
  the answer's came first, the kept list has the answer's place already, because `takeIntoLists` comes before it. If
  this one came first, the page still waits, and it is left alone as today.
- **Not one transaction over both stores,** the todo's first idea: a list that is handed over a moment after the
  answer was taken would still write its old place, and a page turn would wait until every downloaded book's details
  are written.
- **Not a list of what waited, read first,** the second idea: the same moment stays open before that reading.
- **When the kept list is gone by then** (another profile, signed out), no place is written.
- **The model gets the second step.** `TakeList` keeps the list and hands it over, and a new action writes the place:
  either the one that was handed over, or the one in the kept list by then ("the code today"). A config of its own
  keeps the old way and breaks `LastReadWins`. The skill's part "When you change the code" is followed: model, runs,
  then `sync`.
- **If a config with the list passes 100 seconds,** it goes to a smaller size with the reason beside it, as the skill
  did before. A run is cut off at 120.
- **The case of today stays word for word, and a new one forces the moment,** because the old one fails only now and
  then.
- **Stored data stays as it is:** no record is repaired, and nothing runs at a start. A place that an earlier race
  left old is corrected by the next list, as today.
- **Nothing new on the screen.**

## Files you OWN

- `apps/web/src/lib/offline-store.ts` (`refreshOfflineSnapshots`), `apps/web/src/lib/use-library.ts` (the effect in
  `useLibraryList`)
- `apps/web/e2e/progress.replay.spec.ts` (a new case)
- `.claude/skills/verify-reading-place/`: the model, its configs, `SKILL.md`, and `model.json` through the commands
- `corpus/wiki/pwa.md`, "Which place wins" and "Known edges"

## Files you must NOT touch

- `apps/web/src/lib/use-progress-sync.ts`, `apps/api`, `packages/shared`
- Any data folder of the repo. Every run uses the scratch database of the browser specs, with invented books.

## What to do

1. The new case first. The test opens the browser's database itself and holds a writing transaction on the store
   `books`, so the first of the two transactions waits. The answer for page 4 is taken meanwhile, then the test lets
   go. Page 4 has to stay, marked as sent. See it fail every time on today's code. If it can't be made to fail, stop
   and write why, and repair nothing.
2. The model: the second step, the new config that breaks the rule, and the runs.
3. The change, then the model's comments, its `SKILL.md` and the wiki.
4. The case of today ten times, with one worker.

## Acceptance

- The new case fails ten times of ten on the old code and passes ten times of ten on the new.
- "leaves the first page turn of a later visit to be taken" passes ten times of ten, unchanged. On the old code, in
  the same sitting, it fails at least once in ten; if it doesn't, the outcome says so.
- The model's new config breaks `LastReadWins`, and its path has the steps of the new case. Every other config gives
  its recorded result.
- `apps/web/e2e/reading-place.spec.ts`, `apps/web/e2e/downloaded-document.spec.ts` and
  `apps/web/e2e/document-place.spec.ts` pass unchanged with one worker.
- On a scratch profile with four invented books kept by the old code, a walk of a fifth book leaves the four records
  in the browser and their rows on the server the same, field by field.
- `npm run check` exits 0.

## Outcome (2026-12-28)

Done, with one rule more than the Decisions have. A list that is being taken in no longer writes its older place over a
page that was just sent. Web app only: `refreshOfflineSnapshots` in `offline-store.ts` and the effect in
`useLibraryList`. Nothing on the screen changed, and no stored record is touched.

**The moment, forced.** The new case, "is still that page when its write is answered while a list that came before is
being handed over" (`progress.replay.spec.ts`), holds the store `books`, lets the list come, then lets the answer for page
4 be taken, then lets go. On the old code page 1 stood there as sent, 10 times of 10.

- **It goes by the order in which the writes are made.** In a private window, which the specs run in, Chromium 160 lets
  one writing transaction run at a time in the whole database, so the answer's waits behind the held one and can't be
  seen as done before the test lets go. In a profile on disk each store has its own. The order is the same in both, and
  so is the fault.

**The Decisions alone left one path open, and the model found it.** With the places read from the kept list by then,
`today-list` broke `LastReadWins` in 17 steps: Home and an opening both send the same page, a page is turned elsewhere
between the two, and the two answers are taken the other way round. The row in the kept list has the earlier place then,
which is a known edge of `takeIntoLists`, and it was written over the later one. So a book is left out when its row isn't
the one the list came with any more: the answer that brought the new row has seen to its place. What is written is still
what the kept list has at that moment. `use-progress-sync.ts` is as it was.

| Case | Old code | The Decisions alone | Now |
|---|---|---|---|
| is still that page when its write is answered while a list that came before is being handed over | fails, 10 of 10 | passes | passes, 10 of 10 |
| keeps it too when both answers are taken the other way round while a list is being handed over | passes | fails: "the later place stays" | passes |
| doesn't take the places of a list that is being handed over when the reader is signed out by then | fails | passes | passes |

**Each rule broken once,** in a scratch copy:

| Break | What fails |
|---|---|
| the kept list is asked at the hand-over | the first and the third case above |
| the list that was handed over stands in for one that is gone | the third |
| the list in another order is asked | "is taken after the server's list replaced the place here …" |
| a place that is still to be sent isn't left alone | "leaves the first page turn of a later visit to be taken …", where that run stopped |

**The case of today** ("leaves the first page turn of a later visit to be taken", unchanged) passed 10 of 10 now. On the
old code it passed 10 of 10 in the same sitting too, so its failures of 2026-12-25 were not seen again. The new case is
what shows the fault.

**The model** takes a list in two steps (`TakeList`, `WritePlaces`). `Reading.list-handed-over.cfg` keeps the old way and
breaks `LastReadWins` in 8 steps: the list is handed over, a page is read, its answer marks it as sent, the list writes
its old place. In the new case the page was read before the list came. `Reading.list-kept-by-then.cfg` keeps the half fix.
The other 17 configs give their recorded results.

- **Three configs are smaller.** With the second step `today-list` has 5,761,904 states and `fixed` 1,695,200, and with
  one worker on a busy laptop both pass the 120 s at which a run is cut off. Both held in one run by hand. `today-list` and
  `fixed` have no failing write now, `fixed-list` has one and keeps its network, with three places in place of four.

**Stored data:** a scratch profile with four invented books was made by the old code, one of them with a page still to be
sent. After a walk of a fifth book with the new code the four records in the browser and all 8 rows on the server were
the same, field by field, and so was the database's version.

**Checks:** `progress.replay.spec.ts` (18), `reading-place.spec.ts` (57), `downloaded-document.spec.ts` (38) and
`document-place.spec.ts` (47) pass whole with one worker on the finished code, the last three unchanged. The model's 19
configs were run and synced. `npm run check` exits 0. Not run: the other browser specs, a real phone, an image build.
