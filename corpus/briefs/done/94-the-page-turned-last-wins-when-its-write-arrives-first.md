# Brief 94: The page turned last wins when its write arrives first

**Depends on:** 93, which is built, and 95, which changes what happens where an answer is taken in
`use-progress-sync.ts`: build this one after it, and keep the order of the steps there as 93 and 95 left it.

**Builder:** Opus: a migration, a rule inside one SQL statement, two new fields of a request, and a checked model to
keep in step.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 by brief 81. Its model found the two paths, and its replays show them on the real code.

## Context

A page turned with a network is sent without a time, and the server takes it as read when it arrives
(`apps/api/src/features/library/routes.ts`, the progress route). `flush` in `apps/web/src/lib/use-progress-sync.ts`
doesn't wait for the write before it. Two paths follow, both on one device with a slow network.

1. **The earlier page wins.** Page 6 and page 7 are turned, and the write of page 7 arrives first. The server ends
   with page 6. The device holds page 7 as sent, so nothing corrects it, and the other devices open at page 6.
   `Reading.today-turns.cfg` in `.claude/skills/verify-reading-place/` breaks `LastReadWins` in five steps.
2. **The later page is refused.** The write of page 6 arrives after page 7 was turned, and the write of page 7 is lost.
   Page 7 goes later with the time it was read, which is before the server's time for page 6. The server keeps page 6
   and answers with it, and the device takes that for its place.

Both are replayed in `apps/api/test/progress.replay.test.ts`, with the rule marked `expectFailure`, and the first one
in the second case of `apps/web/e2e/progress.replay.spec.ts`.

Waiting for the write before it closes only the first path. `Reading.waits.cfg` breaks the rule with the second: the
page that waited was read before the earlier write arrived.

## Decisions

All settled. None is open. `Reading.fixed.cfg` and `Reading.fixed-turns.cfg` hold with them.

- **The server keeps which page turn of which device it holds.** `reading_progress` gets two columns that may be empty,
  `device` (text) and `turn` (a whole number), in a Knex migration. Rows from before have neither.
- **A write of a place carries `device` and `turn`.** `device` is a random id, made once in a browser and kept in the
  offline store's database, so it goes when the places go. `turn` is one count for the device, kept beside its id,
  one higher for every page that `putLocalProgress` keeps, raised in the same transaction. The place's record keeps
  the count it was given, so a place that is sent later goes with its own. A count, not a time: a clock can be set
  back. A browser that can't keep them sends neither.
- **The count is not only in the place's record** (ruled 2026-12-24, from brief 93's hand-back). Three writers put a
  record in the place of the old one without its fields: `refreshOfflineSnapshots`, `putServerPlace` and
  `replaceOfflineFile` in `offline-store.ts`. A count that lived only there would start again below what the server
  holds for the device, and the device's next page turn would be ignored. The server compares `turn` only with a row
  from the same device, so one count for the whole device orders that device's page turns in every book. Hold it with
  a case: a place that the server's list replaced, then a page turn, and the write is taken.
- **The rule is in the one statement that writes** (`upsertProfileProgress`). From the device the row is from, the
  same `turn` or a lower one changes nothing. A higher one replaces the row whatever the times say, and the row's time
  becomes the later of the two. From another device, or without the two fields, a write works as it does today, and
  the row takes the sender's `device` and `turn`, or none. The answer is the place the server has then, as today.
- **Every sender of a page carries them:** `flush`, `sendPendingPlace` and `sendFromMemory`. The write in
  `routes/read.tsx` that remembers which of a pair was open is no page turn and carries neither.
- **`updateProgressSchema` takes both as optional.** An API from before drops them and a web app from before doesn't
  send them: for both the later arrival wins, as it does today.
- **Rejected: waiting for the write before it.** It leaves the second path, and the write on the way out of the reader
  can't wait.
- **Rejected: the device's own time with every write.** A phone whose clock is behind then loses a page turn, which
  brief 87 repaired.
- **Stays as it is:** a page turned on another device while a write without a time is on its way loses to that write
  (`Reading.slow-elsewhere.cfg`). Only the server compares times across devices.

## Files you OWN

- `packages/shared/src/library-book.ts` (`updateProgressSchema`), `apps/api/src/db/profiles-store.ts`,
  `apps/api/src/features/library/routes.ts` (the progress route), a migration in `apps/api/src/db/migrations/`
- `apps/api/test/progress.replay.test.ts`, and new cases in `apps/api/test/reading-place.test.ts`
- `apps/web/src/lib/use-progress-sync.ts`, `offline-store.ts` (`putLocalProgress`, the record, the id of the device),
  `library-api.ts` (`updateProgress`)
- `apps/web/e2e/progress.replay.spec.ts`
- `.claude/skills/verify-reading-place/`: "When a finding is fixed" in its `SKILL.md`
- `corpus/wiki/pwa.md`, "Which place wins"

## Files you must NOT touch

- What a write with `readAt` from another device does: `apps/api/test/reading-place.test.ts` passes unchanged
- The reader's engines, and what `refreshOfflineSnapshots` does with a list (brief 93)

## What to do

1. The server: the migration, the rule, and cases for it. The same device with a lower, the same and a higher `turn`,
   another device, and no fields at all.
2. The web app: the id and the count, kept and sent.
3. The marks come off the replays, which send the two fields as the web app does.
4. The model's `today` configs take the fixed values, as its `SKILL.md` says, then
   `node vendor/house-style/bin/check-models.mjs sync verify-reading-place`.

## Acceptance

- Both `expectFailure` marks in `progress.replay.test.ts` are gone, and so is the last `test.fail()` in
  `progress.replay.spec.ts`, in its second case.
- After the server's list has replaced a place here, the next page turn is taken.
- From another device, and without the two fields, the server does what it does today.
- A browser whose database was cleared sends a new id, and its first page turn is taken.
- `check-models.mjs run verify-reading-place` gives the recorded result for every config.
- `npm run check` exits 0. Deploy step: the API, then the web app, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 94)". Nothing new is on the screen. The API is deployed first and
the web app after it; the other order breaks nothing, because the API from before drops the two fields and the new API
takes a write without them as before.

- **What the API from before does with `device` and `turn`: it drops them.** `updateProgressSchema` is a plain
  `z.object` (`packages/shared/src/library-book.ts`), which strips keys it doesn't know. On the code from before, the
  replays that send both were answered 200 and failed with page 6 where page 7 was due, and a count of 1.5 was
  answered 200 too. The new API refuses that one with 400.
- **The migration is `20261224000000-progress-page-turn`:** `device` (text) and `turn` (integer) on
  `reading_progress`, both may be empty, no row is changed. Tried on a throwaway database with three invented rows of
  the shape from before: the new API came up healthy on it, and the rows were the same after the migration, after one
  step back and after the step forward again.
- **The rule is in the one statement** (`upsertProfileProgress`). The `WHERE` of the upsert is a `CASE`: from the
  device the row is from, only a higher `turn` writes, and the row's time is then the later of the two. Otherwise the
  times decide as before. The row takes the sender's `device` and `turn`, or none. One of the two fields without the
  other counts as none.
- **The browser's id and count are one record among the places** (`~this-browser`, `countPageTurn` in
  `offline-store.ts`), not a store of their own. A new store needs an upgrade of the browser's database, which a tab
  of the app from before holds up for as long as it is open, and a page turn now waits for the transaction that counts
  it before it is sent. The record has no book, so no list of places returns it.
- **`flush` waits for that transaction, then sends.** The place's record keeps the count it was given, and
  `sendPendingPlace` sends it later with that one (`pageTurn` on `PlaceHere` and on a place that waits).
- **Past the Decisions, twice.** The write on the way out of the reader can't wait for a transaction, so it goes with
  a count that an earlier transaction of its tab held back, or with none (`pageTurnAhead`), and its page is kept with
  that count. And the count goes up for every page that `putLocalProgress` is given, also one that is not kept because
  the copy is another version by now: that page stays in memory, and `sendFromMemory` could carry no count otherwise.
- **A count the browser never kept, closed before the push.** The first build took the count for the way out from
  memory, one past the last that the tab saw. A page that is torn down keeps nothing: after a real unload right after
  a page turn the server had page 3 with count 3 and the browser page 2 with count 2, five times of five. The first
  page turn of the next visit then got that count again, the server kept its page, and the place here took the
  server's. Now each transaction that counts a page writes the next count into the browser's record as used and holds
  it back for one write on the way out. Counts go up by two, and no write carries a count that the browser could give
  out again. A second page on the way out before the next transaction goes without a count. After the repair the same
  unload left the server with count 4 and the browser's record at 4, five times of five.
- **Three specs hold that.** The replay failed on the first build with page 3 where page 4 was due. Two pages on the
  way out with nothing kept between them: the second had a count there. And a page on the way out that is kept after
  all has the count it went with, and the next page turn a higher one; that one passed on the first build. Each rule
  was broken once in a scratch copy and a spec caught it: the held-back count not written, handed out twice, the kept
  page given a new count. Three counts that two other specs name moved from 2 to 3.
- **The model stays as it is.** Its count is the number of the place. A count behind the one that was sent needs a
  count apart from the place on every write and on the server's row, and a step that loses the keep.
- **The new case fails on a count that lives in the record.** With the count taken from the place's record, in a
  scratch copy, two specs failed: the server's list replaces the place here and an earlier write of this phone arrives
  after it, and a book is saved for offline reading. In both the server kept its page and the next page turn was lost.
  A list alone could not make it fail: on a plain book the list differs from a page that was sent only after another
  device wrote, and then the server's row is no longer this phone's, so no count is compared. The earlier write that
  arrives late makes the row this phone's again.
- **Tests, each seen to fail first.** `progress.replay.test.ts` without its two marks, and with the time of the later
  page. Nineteen cases in `reading-place.test.ts`: the same device with a lower, the same and a higher count, another
  device, a new id that counts from one, and no fields. Nine of them failed on the code from before; the other ten say
  what stays as it was, and each failed once when its rule was broken. In `progress.replay.spec.ts`: the second case
  without `test.fail()`, the page written on the way out, the two cases above, a browser whose stored places were
  cleared, and a page that waited and goes with its own count.
- **Each rule was broken once.** On the server: the same count taken, a lower one taken, the time not the later one,
  any device counted as the same, a write without a count taken for the row's device, the time kept from the row, the
  row keeping its old device, the route dropping the count, one field taken for two. In a scratch copy of the web app: the count in the record, the way out without a count, `flush` without it, a
  page that waited without it, the id kept outside the database, the count not raised. A test caught each.
- **The model:** the four `today` configs have the server that knows the device, and `Reading.by-arrival.cfg` keeps
  the old one and still breaks `LastReadWins`. `check-models.mjs sync`, then `run`: all fifteen as recorded.
- **Not held by a test:** the count of a page that `sendFromMemory` sends, which needs a document whose copy is
  another version while the server is away, and two tabs of one browser on the same book (the known edge in
  [pwa.md](../../wiki/pwa.md)). The page on the way out is tried with a `pagehide` event: leaving by the button took
  longer than the reader waits before it sends by itself.
- **Left:** `offline-store.ts` has 625 lines, and the structure check warned about it before at 556.
  `markLocalProgressSynced` still compares the device's times; it could go by the count now
  ([the todo](../../todos/what-the-kept-list-brief-left.md), item 3).
