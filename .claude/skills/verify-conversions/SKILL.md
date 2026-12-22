---
name: verify-conversions
description: Model-checks converting a book while Cancel, Delete, another conversion, a failed write or a killed server comes in between, so that a cancelled conversion adds no book and the status is true. Use before and after a change to startConvert, finishJob, cancelConvert, deleting a book, the convert columns or the start-up sweep, and when check-models.mjs says verify-conversions failed.
---

# Verify converting a book

A small TLA+ model of the code, checked by TLC in every order the steps can happen, and a replay of each broken path on
the real code.

| Rule in `Converting.tla` | The harm when it breaks |
|---|---|
| `CancelledMeansNoBook`: after Cancel was answered, no converted book appears | You stopped it, and it is there |
| `OneAtATime`: one conversion runs at a time | Two Calibre processes on a small server |
| `NoFileIsLeft`: once nothing runs, no file is left that no book has | The disk fills with files nobody can see |
| `StatusIsTrue`: once nothing runs, "ready" means that there is a converted book, and "running" is never left | "Try again" does nothing, or "Switch to EPUB" opens nothing |
| `AConvertedBookOpens`: every converted book has its file | "Ready", and the book doesn't open |

## What it found

The code of 2026-12-22 broke all five. Each path was replayed on the real code and has a brief. All of them needed two
things within a few milliseconds of each other. All of them are fixed, and the code holds.

- **`CancelledMeansNoBook`, fixed.** Cancel came after `finishJob` had looked at `job.cancelled` for the last time, and
  was answered at once (`answers-at-once`). It waits for the end of the job now.
  [Brief 79](../../../corpus/briefs/done/79-a-late-cancel-leaves-no-converted-book.md). Looking once more after the
  rename has the same fault (`looks-again`).
- **`OneAtATime`, fixed.** Convert a book, delete it and convert another one at once: two conversions ran. Same brief
  (`looks-once`).
- **`NoFileIsLeft`, fixed.** Deleting the book in that moment left the converted file (same brief, `reads-first`), and
  so did a server that was killed between the rename and the insert (`no-mark`).
  [Brief 80](../../../corpus/briefs/done/80-a-converted-book-and-its-status-change-together.md).
- **`StatusIsTrue`, fixed.** The server was killed between the insert and the status, or a "ready" that was kept for
  later was written after the converted book was deleted. Brief 80 (`one-by-one`).
- **`AConvertedBookOpens`, fixed.** The server was killed while Cancel deleted the converted book, and the file went
  before the row. Brief 80 (`file-first`).
- **`StatusIsTrue`, by a second way, fixed.** `?force=1` deleted the converted book, then heard "busy"
  (`deletes-first`). The option is gone, and converting alone can't break the rule (`today-no-again`).
  [Brief 61](../../../corpus/briefs/done/61-converting-again-no-longer-deletes-first.md).

`Converting.fixed.cfg` holds with all the fixes, which is the code today. Each `today` config looks at one rule in the
place where it broke, and each other config keeps one old value, or half a fix, that still breaks its rule.

## Run it

```sh
node vendor/house-style/bin/check-models.mjs run verify-conversions
cd apps/api && node --import tsx --import ./test/setup.ts --test test/convert.replay.test.ts
```

The first needs Java 11 or later and takes about a minute. The second takes about twenty seconds and needs no Calibre,
because it puts a small script named `ebook-convert` first on the `PATH`. For a new finding, a plain test does the steps,
and the rule is a test with `expectFailure`, which turns red once the bug is gone.

`apps/api/test/connection.ts` lines the steps up. The server has one database connection and hands it out in the order
it was asked for, so a test that holds it decides which statement comes next. A transaction is one turn. The killed
server is a real process (`test/fixtures/convert-until-killed.ts`). What a start repairs is in
`test/convert-startup.test.ts`.

## When you change the code

1. Change the model in the same way. The comment over each action names its function. One action is one SQL statement or
   the code between two `await`s. Every statement waits in one line, `line`, as it does in the pool of one.
2. Run both commands. Read a broken rule's path with `/statechart`, then find each of its steps in the code. If a step
   can't happen there, the model is wrong; if every step can, it is a bug, and a replay shows it.
3. `node vendor/house-style/bin/check-models.mjs sync verify-conversions` records the files' contents, once every run
   gives its recorded result. Run it only after steps 1 and 2.

A change that touches a covered file and none of the steps needs only step 3, after you have looked.

## When a finding is fixed

1. Remove `expectFailure` from its replay.
2. Set the fixed value in every `today` config, because each of them describes the code as it is. In `model.json` the
   config of the fixed rule becomes `holds`.
3. Move "(the code today)" in the model's comment to the new value.
4. Keep one config with the old value that still breaks the rule. Most fixes have one already, named above.
5. Move the finding's line above to the past tense, repoint its link to `done/`, and `sync`.

## What it covers, and what it doesn't

- Two books, three requests, one kill and one failed write of a status, in any order. Every request is Convert, Cancel
  or Delete.
- Calibre takes seconds, so every statement that waits is through before it ends by itself.
- The model starts at the route's own look-up of the book. What a request does before that (signing in, the profile)
  changes only when it arrives. So does the look-up of a document's versions at the start of `deleteBookWithArtifacts`.
- Left out: a kill between a deleted book's row and its files, which leaves the source's file too and has nothing to do
  with converting; the grade "poor", which is written like "ready"; the time limit, which ends like any other failure;
  a transaction that fails, which is answered by deleting the file; a DELETE of the converted book itself, which no page
  sends and which takes the same `deleteConversion`; and `settleConvertStatuses`, which repairs what older code left.
