---
summary: How a conversion ends (2026-12-22) — the last look at Cancel, what Cancel, Delete, a second Convert and a stopping server do while the converted book is being added and how long each can wait, the one transaction and the `.adding` marker, what a killed server finds and repairs at its next start, and the checked model (verify-conversions).
updated: 2026-12-22
---

# The end of a conversion

A conversion takes minutes and its end takes a few milliseconds: the file is renamed into place, the converted book's
row is added, the source book's status is written. [conversion.md](conversion.md) has the rest of the job. The code is
in [convert.service.ts](../../apps/api/src/features/library/convert.service.ts) and
[service.ts](../../apps/api/src/features/library/service.ts).

## Cancel, Delete and a stop

`finishJob` looks at Cancel after every step. The last look, `finishUnlessCancelled`, marks the job as finishing in the
same turn, with no `await` in between.

| What comes in | Before the last look | After it |
|---|---|---|
| Cancel | Kills Calibre and answers. It doesn't wait for the process to end | Waits for the job, then deletes what came out. The answer is yes, also when nothing did |
| Delete the book | The same, then the book goes | The same wait, then both books and both files go |
| The server stops | Kills Calibre | Waits for the job, and the converted book stays |

- **Delete looks for the converted book after the job is over**, never before. Until then there may be none yet.
- **Delete looks for a job twice.** A Convert that waits on its claim at the first look starts Calibre before the row
  goes. The second look, right after the delete, stops it.
- **A free slot isn't enough to start.** Deleting a book gives its slot in the database back while its conversion still
  runs. So `startConvert` looks at the running jobs again once it has the slot. If there is one, it gives the slot back
  and answers "busy".
- **The wait has an end.** The job makes a few statements, and each waits for the database for two minutes at most. A
  rename that hangs means that the library's disk hangs. Then Cancel gets no answer, the slot stays taken, and a restart
  clears both. A stopping server waits ten seconds (`SHUTDOWN_DELAY_MS`), then ends anyway.

## One change, whole or not at all

A converted book is a file, a row in `books` and a status on its source book. The row and the status are written in one
transaction (`insertConvertedBook`), and so are the row's deletion and "none" (`deleteConvertedBook`). A file can't be
part of a transaction, so an empty file beside it, `<id>.<format>.adding`, says that the two may not agree yet:

- **Adding:** marker, rename, transaction, marker away.
- **Deleting** (`deleteConversion`): marker, transaction, file away, marker away.

| The server is killed | It finds at the next start | You see |
|---|---|---|
| Before the rename | `<source>.converting.<format>`, "running" | "Failed", with Try again |
| Before the transaction that adds | A marked file without a row, "running" | The same |
| After it | The row, "ready", perhaps the marker | The converted book |
| Before the transaction that deletes | The row, "ready", the marked file | The converted book |
| After it | A marked file without a row, "none" | Convert |

A transaction that fails is undone whole: the file goes, and the status says "failed". Only "failed" and
"none" are ever kept for later (`pendingStatusWrites`), and neither can promise a book that isn't there.

The table covers a killed process, not a power cut or a crashed machine. There SQLite can lose its last commit while the
files keep theirs, so a row and its file can disagree in ways no marker records.

## At the start

1. `settleConvertStatuses` in [bootstrap.ts](../../apps/api/src/db/bootstrap.ts) puts right what a server from before
   2026-12-22 left. A book with a converted one is "ready" or "poor", anything else becomes "ready". A book without one
   is never "ready" or "poor", that becomes "none".
2. `reapInterruptedConversions` turns "running" into "failed".
3. `sweepInterruptedOutputs` deletes the half-written files. A marker whose book has a row only goes itself, any other
   takes its file with it. [server.ts](../../apps/api/src/server.ts) waits for this before it listens, so the sweep never
   meets a new conversion.

- **What a start doesn't repair:** a converted file that an older server left without a row has no marker, so nothing
  says that it may go. A converted book whose file an older server deleted before the row still says "ready".
- **Back to an older version:** the database has nothing new in it. An older server ignores a marker and leaves it on
  the disk, and the next newer one sweeps it.

## The checked model

The [verify-conversions](../../.claude/skills/verify-conversions/SKILL.md) skill walks a TLA+ model of all this in every
order (brief 55), and `apps/api/test/convert.replay.test.ts` replays each path it found on the real code, with a server
that is really killed. The code of 2026-12-22 broke five rules. Briefs 61, 79 and 80 fixed them, and the model holds with
today's code.
