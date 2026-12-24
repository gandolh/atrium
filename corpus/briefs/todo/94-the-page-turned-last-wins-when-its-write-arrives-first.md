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
