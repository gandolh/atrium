# Brief 76: A title typed back to what it was is saved

**Depends on:** none. Briefs 58, 66 and 77 change the same editor.

**Builder:** Sonnet: one comparison.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55. The path came out of its checked model of a note (`.claude/skills/verify-notes`) and was
seen in a browser the same day. Line numbers are from that day.

## Context

You change a note's title, wait a second, think better of it and type the old title back. The page says "Saved". The
server keeps the title you took back, and so do the list and your other devices.

`apps/web/src/notes/NoteEditor.tsx`, the effect on `[title, pages]`, compares with the text the note opened with
(`seeded`) and returns before `markDirty` when they are the same. That was meant for the first draw. After a save it
is wrong: the last text that was sent is another one.

Ink and text boxes don't have this, because a drawn page is always a new object, also after Undo.

## Decisions

All settled. None is open.

- **Compare with the last text that was marked,** not with the first. The mark starts as the opened text and moves
  with every `markDirty`.

## Files you OWN

- `apps/web/src/notes/NoteEditor.tsx`, that effect
- `apps/web/e2e/notes.replay.spec.ts`, the test "a title typed back to what it was is saved too"
- `.claude/skills/verify-notes/`

## Files you must NOT touch

- `apps/web/src/notes/use-notes.ts`

## What to do

1. Run the test. It ends at `test.fail()`, so it passes while the bug is there.
2. Make the change, see the test turn red, and remove its `test.fail()`.
3. Follow "When a finding is fixed" in the skill: `BackCounts` becomes `TRUE` in the `today` configs.

## Acceptance

- The test passes without `test.fail()`.
- Opening a note and leaving it sends no save.
- `node vendor/house-style/bin/check-models.mjs run verify-notes` is clean. `npm run check` exits 0. Deploy step: web
  only, the owner's.
