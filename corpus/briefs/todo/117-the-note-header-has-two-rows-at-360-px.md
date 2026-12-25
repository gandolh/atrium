# Brief 117: The note header has two rows on a small phone too

**Drawing:** design/117-the-note-header-has-two-rows-at-360-px/, approved 2026-12-25. Where a number here and the
drawing differ, the drawing wins.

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

## As drawn

- The header at 360 px in three states: just saved, not yet saved, and "Not saved, retrying". The numbers of the
  Context (228 and 180 px) are the bottom of the note tools, not the page's edge.

## Decisions

All settled. None is open.

- **Only widths below 380 px change.** At 390 px and up it is as approved with brief 85.
- **The class is `max-[380px]`:** Tailwind leaves the number itself out, so `max-[379px]` would miss a phone of 379
  px.
- **Nothing is hidden or renamed** but the check mark, and each button stays 44 px high.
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

- The built page is captured beside the pictures in `design/117-the-note-header-has-two-rows-at-360-px/`, and the
  outcome names every difference.
- The spec passes at 360 px. The bottom of the note tools is at most 184 px down when the note is saved or not yet
  saved, and at most 204 px with "Not saved, retrying". The page's own edge is 24 px lower.
- A capture at 390 px is the same as before the change.
- Captures at 360 px match the drawing in all three states.
- `npm run check` exits 0.
