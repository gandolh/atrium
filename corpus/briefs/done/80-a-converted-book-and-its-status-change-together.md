# Brief 80: A converted book and its status change together

**Depends on:** 79. A late Cancel writes its status over the new one otherwise, and the model breaks again.

**Builder:** Opus: transactions, and what a stopped server leaves behind.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55. The paths came out of its checked model of a conversion
(`.claude/skills/verify-conversions`) and were replayed on the real code the same day, with a server that was really
killed. Line numbers are from that day.

## Context

A converted book is a file, a row in `books` and a status on the source book. They are written one after the other. If
the server stops in between, or a write fails, they don't agree afterwards.

- **Stopped after the row, before the status:** the source says "failed" for ever. "Try again" is the only button, and
  it finds the converted book and does nothing. The book is there and nothing opens it.
- **Stopped after the file, before the row:** the file stays on the disk and no book has it. Nothing cleans it up.
- **Stopped while Cancel deletes the converted book:** the file goes first. The row stays, the source says "ready", and
  the book doesn't open.
- **The write of "ready" fails and is kept for later** (`pendingStatusWrites`). The page still says "Converting", so you
  press Cancel, which deletes the converted book. The next conversion of any book writes the kept "ready", and the page
  offers "Switch to EPUB" for a copy that isn't there, with no way to convert again.

Each of these needs a stop or a failed write in a few milliseconds. They matter because none of them heals.

## Decisions

All settled. None is open. The model holds with them (`Converting.fixed.cfg`).

- **The row and its status are written in one transaction.** So are the deletion of the row and "none". A good
  transaction also drops the write that was kept for that book (`Converting.one-by-one.cfg`).
- **The status of a conversion that failed, or was cancelled, is written and kept as today.**
- **An empty file marks the converted file:** `<id>.<format>.adding`, written before the rename and removed after the
  transaction. Cancel writes the same marker before it deletes the row, and deletes the file after it
  (`Converting.no-mark.cfg`, `Converting.file-first.cfg`).
- **On start, a marker whose book has no row takes its file with it.** A marker whose book has a row only goes itself.
  This belongs to `sweepInterruptedOutputs`.
- **`server.ts` waits for that sweep before it listens,** so that it never meets a new conversion.
- **On start, a book that is stuck already is set right,** beside `reapInterruptedConversions`: with a converted book,
  "running" and "failed" become "ready". Without one, "ready" and "poor" become "none". After the change no new ones
  come, so the model has no step for this.

## Files you OWN

- `apps/api/src/features/library/convert.service.ts`, `service.ts`, `apps/api/src/db/library-store.ts`,
  `bootstrap.ts`, `apps/api/src/server.ts`
- `apps/api/test/convert.replay.test.ts`, the groups with a killed server and the kept status, and its helpers
  `connection.ts` and `fixtures/convert-until-killed.ts`
- `.claude/skills/verify-conversions/`

## Files you must NOT touch

- `calibre.service.ts`, the web app, `apps/api/test/convert-status-write.test.ts`

## What to do

1. Run the replay. Its rules are tests that are expected to fail, so it passes while the bugs are there.
2. Write the two transactions, then the marker, then the sweep, then the repair. Test the sweep with a marker beside a
   book that has a row and one beside a file that has none, and the repair with a row in each wrong state.
3. A transaction is one turn on the connection, so the child in `convert-until-killed.ts` can now be killed only while
   the transaction waits for its turn. Change its moments to that, for the conversion and for Cancel.
4. Remove `expectFailure` from the four rules. Where a plain test above one says what the bug left behind, it now says
   what the fix leaves.
5. Follow "When a finding is fixed" in the skill, for `Together`, `Marks` and `RowFirst`.

## Acceptance

- The four tests pass without `expectFailure`.
- After a kill at any moment and a new start, the status is "ready" with a converted book that opens, "none" or
  "failed" with no converted book, and no file is left over.
- `node vendor/house-style/bin/check-models.mjs run verify-conversions` is clean. `npm run check` exits 0. Deploy step:
  the API only, the owner's.

## Outcome (2026-12-22)

Built in the commit whose subject ends in "(brief 80)", as decided. How it works now is in
[the page on the end of a conversion](../../wiki/conversion-end.md).

- **Tests:** the four rules pass without `expectFailure`. The killed server now stops at four moments: before and right
  after each of the two transactions. "A status that was kept for later" became "a converted book whose status can't be
  written": a trigger refuses "ready", and then no converted book is added and nothing is kept. `convert-startup.test.ts`
  is new and has the sweep, each wrong status, and every healthy kind of book, which must stay as it is. On the
  code before this brief the four rules, the fourth moment, the sweep and five of the six wrong statuses fail. The sixth,
  "running" without a converted book, was right already. Six parts of the new code were broken one at a time, and a test
  failed for each.
- **By hand:** a server that converts and cancels in a loop was killed 100 times at random moments and started again. No
  status, row or file was wrong afterwards. The same run on the code before this brief went wrong in 60 kills with every
  kind of fault above. The real server swept 401 marked files before it took its first connection.
- **Two things beside the decisions:**
  - "None" with a converted book becomes "ready" at the start too. The page can't get out of that state either: Convert
    finds the converted book and does nothing.
  - "None" is only written when the row was really there. A second Cancel that comes late would otherwise reset the
    status of a new conversion. The model has it too.
- **Model:** `Together`, `Marks` and `RowFirst` have their fixed values in every `today` config, and all of them hold.
  Taking the marker away is a step of its own now, and `NoFileIsLeft` also asks that no marker is left.
- **A database from an older server** is put right at the first start, except for two things. A converted file without a
  row stays on the disk, because nothing marks it. A converted book whose file was deleted before its row still says
  "ready" and doesn't open.
- **Back to an older server:** the database has nothing new in it. An older server leaves a marker, and the file it
  marks, on the disk, and the next newer one sweeps them. Checked with the code of `99859c8`, both ways.
- **Deploy:** the API only, the owner's.
