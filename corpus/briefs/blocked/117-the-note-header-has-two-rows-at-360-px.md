# Brief 117: The note header has two rows on a small phone too

**Blocked by:** the owner's yes to its drawing on the design board

**Depends on:** none.

**Builder:** Sonnet: a layout for one width.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

On a phone 360 px wide the header of a note takes three rows, because "Save" doesn't fit beside the other buttons. The
page then starts at 228 px. At 390 px it has two rows and starts at 180.

The second row is Undo, Redo, the export buttons and Save, and it may wrap (`apps/web/src/notes/NoteEditor.tsx`, the
header, from "Back to notes" down). Save's label is longest once it has saved: a check mark and "Saved" with the time
(`apps/web/src/notes/SaveButton.tsx`). Seen by the builder of brief 85.

## To draw first

- The header at 360 px, just saved, not yet saved, and with "Not saved, retrying". Proposal: below 380 px Undo, Redo
  and the export buttons stand closer together and Save drops its check mark, so everything fits in one row with the
  time still in words. The words don't change.

## Decisions

All settled. None is open.

- **Only widths below 380 px change.** At 390 px and up it is as approved with brief 85.
- **Nothing is hidden or renamed,** and each button stays 44 px high.
- **The failure words may still take a row of their own,** because they matter more than the height.
- **Stored data stays as it is:** when and how a note is saved isn't touched.

## Files you OWN

- `apps/web/src/notes/NoteEditor.tsx` (the header's classes), `apps/web/src/notes/SaveButton.tsx` (classes),
  `apps/web/e2e/note-tools.spec.ts`
- `.claude/skills/verify-notes/model.json`, through the sync command, if the gate says that a file here is covered

## Files you must NOT touch

- `apps/web/src/notes/use-notes.ts`

## What to do

1. Write the spec: at 360 px, with a saved note, Undo and Save have the same top edge.
2. Build it as drawn.
3. If `npm run check` names the model `verify-notes`, run it with `check-models.mjs`, then sync it.

## Acceptance

- The spec passes at 360 px, and the page starts at most 184 px down.
- A capture at 390 px is the same as before the change.
- Captures at 360 px match the drawing in all three states.
- `npm run check` exits 0.
