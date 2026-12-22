---
summary: How a conversion ends (2026-12-22) — the last look at Cancel, what Cancel, Delete, a second Convert and a stopping server do while the converted book is being added, how long each can wait, and the checked model (verify-conversions) with the faults still open in brief 80.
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
- **A free slot isn't enough to start.** Deleting a book gives its slot in the database back while its conversion still
  runs. So `startConvert` looks at the running jobs again once it has the slot. If there is one, it gives the slot back
  and answers "busy".
- **The wait has an end.** The job makes a few statements, and each waits for the database for two minutes at most. A
  rename that hangs means that the library's disk hangs. Then Cancel gets no answer, the slot stays taken, and a restart
  clears both. A stopping server waits ten seconds (`SHUTDOWN_DELAY_MS`), then ends anyway.

## The checked model

The [verify-conversions](../../.claude/skills/verify-conversions/SKILL.md) skill walks a TLA+ model of all this in every
order (brief 55), and `apps/api/test/convert.replay.test.ts` replays each path it found on the real code. Briefs 61 and
79 fixed the ones with Cancel, Delete and a second conversion. A server that is killed in the last moment is still open
([brief 80](../briefs/todo/80-a-converted-book-and-its-status-change-together.md)): its replays are marked as expected
failures.
