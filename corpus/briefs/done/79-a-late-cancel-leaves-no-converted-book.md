# Brief 79: A late Cancel leaves no converted book

**Depends on:** none. Brief 61 deletes `?force=1` in the same service.

**Builder:** Opus: the order of steps between two requests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55. The paths came out of its checked model of a conversion
(`.claude/skills/verify-conversions`) and were replayed on the real code the same day. Line numbers are from that day.

## Context

You press Cancel in the moment a conversion ends. The answer is yes, and the converted book is in the library anyway.

`finishJob` looks at `job.cancelled` for the last time before it renames the file and adds the book
(`apps/api/src/features/library/convert.service.ts`). A Cancel after that look is still answered with yes. The moment
is a few milliseconds long, on a conversion that takes minutes. The page then offers "Switch to EPUB" for a conversion
you stopped.

Two more things go wrong in the same moment.

- **Delete the book instead of cancelling:** the converted file stays on the disk for good, and no book has it.
  `deleteBookWithArtifacts` looked for a converted book before there was one (`service.ts:221`).
- **Convert a book, delete it and convert another one at once:** two conversions run side by side. `startConvert` looks
  at the running jobs, then claims the slot in the database, and the deleted book gave that slot back in between.

## Decisions

All settled. None is open. The model holds with them (`Converting.fixed.cfg`).

- **A job is marked as finishing in the same turn as the last look,** with no `await` between the two.
- **Cancel and Delete wait for a finishing job to end** (a promise on the job, a few milliseconds), then delete what
  came out. Cancel answers yes, also when nothing came out. Looking once more after the rename isn't enough: a Cancel
  after that second look has the same fault (`Converting.looks-again.cfg`).
- **`deleteBookWithArtifacts` looks for the converted book after the job can't add one any more**
  (`Converting.reads-first.cfg`).
- **`startConvert` looks at the running jobs again after it has the slot,** and gives the slot back if there is one. The
  answer is "busy", as today (`Converting.looks-once.cfg`).
- **`cancelAllConverts` waits the same way** when the server stops.

## Files you OWN

- `apps/api/src/features/library/convert.service.ts`, `service.ts`
- `apps/api/test/convert.replay.test.ts`, the first three groups
- `.claude/skills/verify-conversions/`

## Files you must NOT touch

- `calibre.service.ts`, the routes, the web app, `apps/api/test/convert-status-write.test.ts`

## What to do

1. Run the replay. Its rules are tests that are expected to fail, so it passes while the bugs are there.
2. Make the four changes and remove `expectFailure` from "no converted book appears after it", "no converted file is
   left behind" and "one conversion runs at a time". The steps above "deletes both books" hold the connection while the
   delete is on its way. If your version waits there, change the steps and keep the rule.
3. Follow "When a finding is fixed" in the skill, for `LateCancel`, `ReadsCopy` and `LooksTwice`.

## Acceptance

- The three tests pass without `expectFailure`.
- A Cancel in the middle of a conversion answers as fast as today.
- `node vendor/house-style/bin/check-models.mjs run verify-conversions` is clean. `npm run check` exits 0. Deploy step:
  the API only, the owner's.

## Outcome (2026-12-22)

Built in the commit whose subject ends in "(brief 79)", as decided. How it works now is in
[the page on the end of a conversion](../../wiki/conversion-end.md).

- **Tests:** the three rules pass without `expectFailure`. In "deletes both books" the test now lets go of the
  connection with the delete's first statement still in the line, because the delete no longer reads the converted book
  before it stops the job. The new steps show the fault on the old code too. Three tests are new: Cancel in the middle
  is answered while Calibre's process still holds its output open, Cancel is answered with yes when the converted book
  can't be added, and a stopping server waits for the book. Each change was undone by hand and its test failed.
- **Speed:** 60 Cancels in the middle of a conversion took 1.2 ms in the median, on the old code and on the new one.
  All were answered before the job was over.
- **Model:** `LateCancel`, `ReadsCopy` and `LooksTwice` have their fixed values in every `today` config.
  `Converting.today-cancel.cfg` and `Converting.today-one.cfg` hold. `Converting.answers-at-once.cfg` is new and keeps
  the old Cancel. `Converting.today-file.cfg` still breaks, because of the killed server (brief 80).
- **When nothing came out**, Cancel says yes and the book says "failed", with the reason. That is what happened.
- **Deploy:** the API only, the owner's.
