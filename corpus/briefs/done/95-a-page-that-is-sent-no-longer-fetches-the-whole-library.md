# Brief 95: A page that is sent no longer fetches the whole library

**Depends on:** 93, which is built. Brief 94 changes `use-progress-sync.ts` too: build this one first.

**Builder:** Opus: the order of a list, a write and their answers again, with a checked model to keep in step.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from brief 93's hand-back. Paths are under `apps/web/src/` unless they say otherwise.

## Context

Brief 93 closed a fault: a list that was asked for before a place was answered could put the old place back. Its
repair is `refreshList()` in `lib/use-progress-sync.ts`, called where an answer is taken, in `flush` and in
`sendPendingPlace`. It invalidates every list of the reader, which drops a list that is on its way and asks for a new
one.

That has a cost and a hole.

- **The cost.** The reader itself holds the list (`lib/use-hydrate-book.ts`, the `library` query, and
  `routes/read.tsx`, `libraryQuery`). So every page turn that is sent, 1.2 seconds after the page was turned, now
  fetches the whole library list. Before brief 93 a page turn sent one small write.
- **The hole.** `invalidateQueries` doesn't cancel the first fetch of a list that has no rows yet. Home's list in an
  order that wasn't shown before, asked for while a place is being sent, can still arrive after the answer with the
  old place. The next list corrects it. Brief 93's outcome and `corpus/wiki/pwa.md`, "Known edges", name it.

The write's answer is the book's row as the server has it then (`updateProgress` in `lib/library-api.ts` returns a
`LibraryBook`). So the kept lists can be corrected from the answer, without a fetch.

## Decisions

All settled. None is open.

- **When an answer is taken, no list is fetched.** In its place, in this order and before the place here is marked as
  sent:
  1. every fetch of a list of this reader that is on its way is cancelled (`cancelQueries`), the first fetch of a list
     too;
  2. the book's row in every kept list of this reader takes the answer's row, in every order that is kept;
  3. those lists are marked as old without being fetched (`refetchType: "none"`), so Home asks again the next time it
     is drawn with a network.
- **A corrected list is not a list that has just come.** `useLibraryList` hands a list to `refreshOfflineSnapshots`
  when its `dataUpdatedAt` changes (brief 93). A row put into a kept list must not look like that: keep the list's
  time when you write the row (`setQueryData` takes `updatedAt`), and hold it with a spec.
- **The order of a kept list stays as it was** until the next fetch. Home drawn without a network shows the new place
  on the book's row, in the list's old order.
- **Brief 93's rejection still stands in what it was about:** correcting one kept list alone leaves a second list in
  another order old. Here every kept list of the reader is corrected, and a list that is on its way is dropped.
- **The other callers of an invalidation stay as they are** (an upload, a removal, a conversion): they are rare, and a
  new list is what they are for.
- **The model says the same.** In `.claude/skills/verify-reading-place/` the step that drops a list and asks again
  becomes one that drops it and corrects what is kept. `LastReadWins`, `UnsentIsKept` and `SentHoldsWhatWasSent` hold
  in the configs where they hold today, and `fresh-lists` still breaks.

## Files you OWN

- `lib/use-progress-sync.ts` (`refreshList` and its two callers), `lib/use-library.ts` (only if the effect in
  `useLibraryList` needs it)
- `apps/web/e2e/progress.replay.spec.ts`, and new cases beside it
- `.claude/skills/verify-reading-place/`
- `corpus/wiki/pwa.md`, "Which place wins" and "Known edges"

## Files you must NOT touch

- `apps/api/`
- `lib/offline-store.ts`: what is kept in the browser's database stays as brief 93 left it
- What brief 94 owns: the missing time in `flush`, the server's rule

## What to do

1. A spec that counts requests: a book is read for five page turns with a network, each sent, and the list is asked
   for no more often than before the first page turn. See it fail on today's code.
2. A spec for the hole: Home's list in an order that isn't kept yet is asked for while a place is being sent, and is
   held back until after the answer. See it fail on today's code, or say exactly why it can't be reached.
3. The repair. Then every case of `progress.replay.spec.ts` and `reading-place.spec.ts`, unchanged except where a case
   counts list requests.
4. The model, then `node vendor/house-style/bin/check-models.mjs sync verify-reading-place`.

## Acceptance

- Five page turns that are sent fetch the list no more often than none does. Give both numbers, before and after.
- Home drawn without a network after those page turns shows the last one on the book's row.
- A list that was asked for before a place was answered, the first fetch of a list too, doesn't change the place here
  when it arrives after it.
- A row put into a kept list isn't handed to `refreshOfflineSnapshots`.
- Every case of `reading-place.spec.ts` passes unchanged.
- `check-models.mjs run verify-reading-place` gives the recorded result for every config.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 95)". Web only: nothing under `apps/api/` changed, and
`lib/offline-store.ts` is as brief 93 left it. Nothing new is on the screen. The owner deploys the web app.

- **Both claims of the Context hold.** `routes/read.tsx` keeps an enabled observer on the list while a book is open, and
  a browser run counted one list for every page turn that was sent. In the installed `@tanstack/query-core` (5.101.2)
  a fetch on its way is cancelled by a refetch only when the list already has rows, so an invalidation left a first
  fetch alone.
- **The numbers.** Before the repair a book that was opened from Home asked for the list 3 times with no page turned,
  and 8 times with five page turns that were sent. After it both are 2: the write that every opening sends asks for
  none either.
- **`takeIntoLists` replaces `refreshList`,** in `flush`, `sendPendingPlace` and the sender of a page kept in memory,
  each time between the answer and the mark. It cancels every list of the write's reader that is on its way, puts the
  answer's row into every list that is kept, with the list's own time, and marks the lists as old.
- **One list is still asked for: one that was dropped while it is drawn.** A cancelled first fetch leaves the list
  without rows and idle, and nothing asks again, so Home would never show it. A list that was on its way and has an
  observer is asked for again after the rows are set. A page turn in the reader has no list on its way, so it asks for
  none. This is the one place where the build goes past the Decisions' "no list is fetched".
- **The lists are those of the write's reader,** not of the profile that is active when the answer comes: the answer's
  row has that reader's place.
- **The hole could be made to fail.** Home sends a place that waited, the order is changed to Title meanwhile, and that
  first list is held back until the place is marked: on the code as it was the record took the place from before.
- **Three specs in `progress.replay.spec.ts`.** The count over five sent page turns, which ends with Home drawn without
  a network at the last page (it replaces the case that waited for a list after a write, which no longer comes). The
  first list in another order. And a list that took a row: a place that came with a later list in another order stays
  when the list Home kept takes the rows of two answers. The last one passes on the code as it was, where no row is
  written, and fails once the row is written without the list's time.
- **Each rule was broken once in a scratch copy, and a spec caught it:** the row written without the list's time (the
  kept-list spec, and the one of the answer taken twice), no cancel (the first-list spec), the lists fetched again (the
  count), no row put into the lists (the count spec, at Home's row), a dropped list not asked for again (both
  specs that wait for Home to hand a list over). Taking the answer into the lists after the mark is still caught by
  nothing, as in brief 93.
- **A new edge, in `corpus/wiki/pwa.md`:** the row of a kept list is from the answer taken last. Two answers for one
  book that are taken the other way round leave the earlier place on the row until the next list. The place kept for
  reading without a network is not changed by it.
- **The model:** the value `"fresh, asked again"` is `"fresh, corrected"`. At every answer the step drops a list on its
  way and the kept list takes the answer's place, and a list that arrives is kept in every config but `fresh-lists`. The
  three rules are word for word as they were, and all fourteen configs give the recorded result. The three configs with
  the list are about three times as large: `fixed-list` 1,462,456 states in 43 s, `today-list` 1,201,400 in 33 s,
  `fixed` 428,668 in 11 s.
- **Checks:** `npm run check` exits 0, on its second run: the first stopped at the format check of the spec file alone.
  `progress.replay.spec.ts` on a scratch server: seven cases, exit 0, the second one the expected failure of brief 94.
  `reading-place.spec.ts`, unchanged: all 27 cases passed on the final code, and its nine cases on a page read without
  a network and on a book saved for offline reading right after the repair. `check-models.mjs sync
  verify-reading-place` and a `run` after it gave the recorded result for all fourteen configs.
- **Not run:** a phone, and the image build, which is the owner's.
