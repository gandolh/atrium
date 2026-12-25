# Brief 100: A browser put back from a backup keeps the pages you turn

**Depends on:** 99.

**Builder:** Opus: a wrong rule here brings back an older page.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Each browser counts the pages it turns, and the server takes only a higher count from the same browser. When a
browser's data is put back from an older copy, its count is too low, and the server refuses its pages until it has
caught up. The second of two tabs on one book can lose one page the same way.

`upsertProfileProgress` (`apps/api/src/db/profiles-store.ts:135-168`) refuses a lower count from the row's own device,
whatever the times say. The answer (`apps/api/src/features/library/routes.ts:329-333`) is the book with the row's
place, and doesn't say why. `corpus/wiki/pwa.md:184-186` lists this as a known edge. Read in the code, not run.

## Decisions

All settled. None is open.

- **The answer to a progress write has one more field, optional:** the row's count, and only when the row is of the
  device that wrote. So no device learns another one's id. It is its own schema in
  `packages/shared/src/library-book.ts`, the book plus that field, and the web takes the field off before the row goes
  into a list.
- **The browser counts on only when all three hold:** the row's count is above the one it sent, its record still holds
  the page with the count it sent, and that page was read after the row's `lastReadAt`. The second keeps a slow
  earlier write from winning. The third keeps an old unsent page from a backup from replacing a newer one.
- **Then, in one transaction,** the browser's count goes above the row's, the record gets a new count, and the counts
  held back are dropped. The page is sent once more, with the time it was read. It never tries a third time.
- **An older API or web app goes on as today:** the field is missing or ignored.
- **Stored data stays as it is:** no migration, no row changed outside the write itself. The two columns are there
  already.

## Files you OWN

- `packages/shared/src/library-book.ts`, `apps/api/src/features/library/routes.ts` (the progress route),
  `apps/api/src/db/profiles-store.ts` (the columns that are read, `:24`)
- `apps/web/src/lib/library-api.ts` (`updateProgress`), `apps/web/src/lib/offline-store.ts`,
  `apps/web/src/lib/use-progress-sync.ts`
- `apps/api/test/reading-place.test.ts`, `apps/web/e2e/reading-place.spec.ts`
- `corpus/wiki/pwa.md` (the known edge), `.claude/skills/verify-reading-place/` (one line in `SKILL.md` that a
  restored browser isn't in the model, and the sync)

## Files you must NOT touch

- The rule in `upsertProfileProgress`, and the migrations

## What to do

1. Force it in a spec: save the browser's places, turn five pages, put the saved places back, turn a page, reload. The
   server must have that page. See it fail. If you can't, stop and write why.
2. Add a spec with an old unsent page in the restored data: the server's newer page must stay.
3. Add a spec with two tabs on one book, each turning and leaving.
4. Write the API test for the field: there for the same device, absent for another device and for a row without a
   count.
5. Make the change. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- The three specs and the API test pass, and the first spec was seen to fail before the change.
- `apps/api/test/progress.replay.test.ts` and `apps/web/e2e/progress.replay.spec.ts` pass unchanged.
- On a throwaway database the rows of other books and profiles are the same before and after.
- The model run holds, and `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 100)". Server and web, nothing new on the screen, no migration. The
owner deploys both, the server first or together with the web app.

- **The fault is real.** Page 2 to 6 are read, the browser's places from before are put back, page 7 is turned: the
  server kept page 6, and the book opened there after a reload. The same after the book was opened again first. Of two
  tabs on one book the first was left by page 3 after the second had sent page 6: page 3 was lost, whether its answer
  was heard or the tab was closed before it.
- **The answer to a progress write is `progressAnswerSchema`,** the book plus `turn`: the count of the place the server
  has, only when that place is from the browser that wrote. `updateProgress` in `library-api.ts` gives the two apart, so
  the count never gets into a list.
- **`sendPage` in `use-progress-sync.ts` is the one way a kept page is sent,** by the reader and by Home or an opening.
  When the row's count is above the one it sent, `countOnFrom` in `offline-store.ts` looks at the three conditions and
  gives a new count in one transaction. The page goes once more with it and with the time it was read. The second answer
  counts, whatever it says.
- **The counts held back are replaced, not only dropped:** the eight after the new count are held back, as whenever a
  page is kept. Without them the page left by next would go without a count.
- **One case goes past the Decisions.** Home and an opening can send the same page at once. The one whose answer comes
  second found another count in the record, took the server's older page, and the book opened there and sent that. It
  now sends the page with the count that the record has got since.
- **What stays lost:** a page whose phone clock is behind the time the server has for the last reading. It fails the
  third condition, and stands under Known edges in [pwa.md](../../wiki/pwa.md).
- **Ten browser cases, seven seen to fail first,** and five API cases, of which two failed first. The other three of
  the browser hold what must not change: an old unsent page in the data that is put back, a slow earlier write with the
  phone's clock ahead, and a server that doesn't say its count.
- **Each of ten rules was broken once in a scratch copy, and a case caught it:** the time of reading not looked at (the old
  unsent page came back), the record not looked at (the slow earlier write won), the new count not above the row's, the
  old counts still held back, the page sent a third time, the second write without its time, the record not marked as
  sent by the reader or by Home, the count that another sender gave not used, and the API saying its count to every
  browser.
- **Both ways of a half deploy, run:** the web app from before with this API, and this web app with the API from before.
  `progress.replay.spec.ts` passes whole on each (15), and an API case reads the answer as the web app from before does.
- **Stored places:** four invented books kept by the code from before, one of them still to be sent, and the places of
  another profile. In a fifth book the browser's count was put back to 1 after two pages: the next page went with 2,
  was refused, and went once more with 65. After that walk the records of the four in the browser and the eleven other
  rows of the server's table were the same, column by column.
- **The model** has no browser that loses its count, so no step of it changed: all fifteen configs gave the recorded
  result in a `run`, then `sync`. Its `SKILL.md` says that a restored browser isn't in it.
- **Checks:** `reading-place.spec.ts` (54) passes whole with one worker, `progress.replay.spec.ts` (15) and
  `apps/api/test/progress.replay.test.ts` (5) pass unchanged, `apps/api/test/reading-place.test.ts` has 29 cases that
  pass. The full `npm run check` exits 0.
- **Not run:** a phone, and the image build.
