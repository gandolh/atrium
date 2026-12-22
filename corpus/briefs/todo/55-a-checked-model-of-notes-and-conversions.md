# Brief 55: a checked model of notes and conversions, and charts of the main flows

**Depends on:** my-personal-skills task 79 (house-style 1.11.0 and plugin 0.98.0).

**Builder:** Opus: it reads code where the order of steps matters, writes a model of it and judges what a broken rule
costs.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by my-personal-skills after reading this repo's code (its wiki page `state-machines-2026-12-22.md`).
Nothing was run here.

## Context

Two places where Atrium can lose something a person made or asked for. A note saves itself while it is written, from
any tab or device that has it open. A conversion runs for minutes in the background, and Cancel can come at any moment
of it.

The tests run this code in one order. A model runs it in every order: `create-formal-verification-skill` describes the
steps in TLA+, a small language for this, and its checker, TLC, tries each order and prints the shortest path that
breaks a rule. `statechart` draws a user flow as a checked Mermaid chart. Both come with the personal-skills plugin.
The rules for using them are one page, the house-style skill's `references/state-machines.md`. Read it first.

## Decisions

All settled. None is open.

- **Four places were not read:** the LaTeX compile service, the jukebox service, the offline store and the catalog
  refresh. Read each against the three conditions of the rules page. One that qualifies gets a brief of its own, not a
  third model here.
- **One skill per subsystem:** `verify-notes` and `verify-conversions`, in `.claude/skills/`.
- **"Suspected" means read, not run.** It is a bug once TLC finds the path and a test replays it on the real code. One
  that doesn't happen is written down too, with the reason.
- **A rule that holds is a result.** The model stays, with a second config that breaks the rule, so that a later
  change to the code is checked against it.
- **No product code changes.** Each bug gets its own brief with the path, the harm and a fix the model has already
  passed. Its replay is a test that is expected to fail, so `npm run check` stays green until the fix is in.
- **TLC stays out of `npm run check`,** because it needs Java. `check-models.mjs` goes in: it fails when code changes
  under a model.

## `verify-notes`: saving a note

**What can happen at the same time.** Two tabs or devices with one note open. Typing while a save is on its way. A
save that fails and is tried again. Leaving the page with something unsaved.

**The rules it must keep**

1. What was typed is on the server or in this browser, or the editor says it isn't saved.
2. An older version of a note never replaces a newer one without the person choosing it.
3. "Saved" is only shown for the text that was saved.

**Read first**

- `apps/web/src/notes/use-notes.ts`: `useNoteAutosave` (`save`, `markDirty`, the retry timer)
- `apps/web/src/notes/NoteEditor.tsx`: leaving the page, and what is kept in the browser
- `apps/web/src/lib/unsaved-stash.ts`: the copy kept in the browser
- `apps/api/src/features/notes/store.ts`: `updateNote`, and the route that calls it

**Suspected**

1. `updateNote` takes whatever comes: the request doesn't say which version it was made from. A tab that was open
   since yesterday, with one letter typed in it, replaces everything written elsewhere since.

The queue inside one tab reads well: one save at a time, and the newest draft is the one sent.

**Where a replay gets in.** `apps/api/test/` runs on `node:test` with a real database. Two updates made from one
version show the first rule.

## `verify-conversions`: converting a book

**What can happen at the same time.** Cancel at every step of a conversion. A new conversion while the old one is
ending. A restart in the middle. A failed write of the status, which is kept and tried again.

**The rules it must keep**

1. After "cancelled" was answered, no converted book appears.
2. One conversion runs at a time, and one that didn't end well leaves no file behind.
3. The status on the source book says what happened to its last conversion.

**Read first**

- `apps/api/src/features/library/convert.service.ts`: `startConvert`, `cancelConvert`, `abandonIfCancelled`,
  `finishJob`, `recordStatusWrite`

**Suspected**

1. The last look at `job.cancelled` comes before the file is renamed and the book is inserted. A cancel in that gap is
   answered with yes, sets the status back, and the converted book is added anyway.

**Where a replay gets in.** `apps/api/test/convert-status-write.test.ts` shows how a conversion runs without Calibre.

## The user flows

`docs/user-flows.md`, one chart for each, 20 arrows or fewer, in the words on the screen. Under each chart: what it
leaves out, and the commit it was read from.

| Flow | Chart these too |
|---|---|
| Add a book and read it | Offline, a file that is refused, going on where you stopped |
| Convert a book | Cancel, a failure, one conversion at a time |
| Write in a notebook | A save that fails, a note that got too large |
| From LaTeX to a book in the library | A compile error |
| Switch the profile | What changes and what stays |

## Files you OWN

- `.claude/skills/verify-notes/`
- `.claude/skills/verify-conversions/`
- The replay: `apps/api/test/notes.replay.test.ts`, with `{ expectFailure: true }`
- The replay: `apps/api/test/convert.replay.test.ts`, with `{ expectFailure: true }`
- `docs/user-flows.md`, and its row in `docs/README.md`
- `vendor/house-style/` (the sync writes it) and `check:conventions` in `package.json`
- `corpus/`

## Files you must NOT touch

- Product code, and the tests that are there already
- `vendor/` and the image's pinned tools

## What to do

1. `npm run house-style:sync -- house-style-v1.11.0`, then `npm run check:conventions`. A new finding sits on a line
   with an apostrophe in its text and was always there: fix it in a commit of its own, the one change to product code
   this brief allows. If the tag doesn't exist, stop and tell the owner.
2. Read the files above, then write each skill by `create-formal-verification-skill`. Each step of the model has the
   name of its function. `<Model>.today.cfg` is the code as it is.
3. Write `model.json`: the files the model covers, and for each config `holds` or the rule it breaks. For a rule that
   holds today, add a config that breaks it. `node vendor/house-style/bin/check-models.mjs run` tells whether TLC
   agrees.
4. Replay each path on the real code, in the file named above.
5. For each bug: put the fix in the model, run it again, and file a brief in `corpus/briefs/todo/`.
6. `node vendor/house-style/bin/check-models.mjs sync <skill>`, then add
   `&& node vendor/house-style/bin/check-models.mjs` to the end of `check:conventions`.
7. Draw the flows by the `statechart` skill's `SKILL.md`.
8. In the wiki: a line in `status.md`, and in the page that describes this code what the model says about it.

## Acceptance

- `npm run check` passes.
- `node vendor/house-style/bin/check-models.mjs run` gives the recorded result for every config, and at least one
  config of each skill breaks a rule.
- Every suspicion above has an answer: a replay and a brief, or the reason it can't happen.
- With one line changed in a covered file, `check-models.mjs` fails. Undo the line.
- `git diff` shows no change to product code outside step 1.
- Every chart in `docs/user-flows.md` shows on GitHub.

## Owner steps

- Before: merge my-personal-skills' branch, push the tag `house-style-v1.11.0`, update the plugin to 0.98.0.
- Before: Java 11 or later on the machine that builds this (`java -version`). TLC downloads itself.
- After: read what broke, if anything did, and say which fix goes first.
