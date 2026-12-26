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

## Outcome (2026-12-27)

Built in the commit whose subject ends in "(brief 117)". Web only, the owner deploys it.

- **As the Decisions say:** below 380 px (`max-[380px]`) Save stands on Undo's row, without its check mark, and the words of
  a failed save take a short line under it, at the right. Classes only, in `NoteEditor.tsx` and `SaveButton.tsx`. Each
  button is 44 px high, and no word changed.
- **The bottom of the note tools,** in px (the page's own edge is 24 lower):

| Width | Saved | Not yet saved | "Not saved, retrying" |
|---|---|---|---|
| 360 before | 228 | 180 | 228 |
| 360 and 379 now | 180 | 180 | 200 |
| 380 and 390, before and now | 180 | 180 | 228 |

  So at 360 px the page doesn't jump by 48 px any more each time a note is changed and saved.
- **The built page is the drawing.** Nine captures (three states at 360 px, with a 12-hour and a 24-hour clock, and at
  390 px) are the same as the ones the drawing was made from, pixel for pixel, but for the Undo arrow: in "not yet saved" it
  fades to its full colour while the picture is taken, 8 of 255 at most.
- **390 px is as before:** the three states captured on the code before this brief and after it are the same, pixel for
  pixel.
- **Every minute of the day fits** at 360 px in English, Romanian, German and Mexican Spanish. The longest is
  "Saved 12:00 a.m.".
- **Two new cases** in `apps/web/e2e/note-tools.spec.ts`, one test in English and in Mexican Spanish. It goes through saved,
  not yet saved (the browser's clock stands still), "Saving…" and refused. On the old code it failed: Save's top edge was at
  106 px and Undo's at 58. Then each rule was broken once in a scratch copy:

| Break | Message |
|---|---|
| the check mark stays | saved: Save at 106, Undo at 58 |
| the 4 px between the buttons stay | the same, in Spanish only |
| Save and the words stay one block | refused: Save at 106, Undo at 58 |
| the words stay before Save | refused: Save at 126, Undo at 58 |
| Save isn't pushed to the right | Save ends at 326, expected 344 |
| the words' line isn't as wide as the row, or not set to the right | the words end at 118, expected 344 |

- **The checked model** `verify-notes` covers both files. Its 16 runs end as recorded, and the files are synced: when and how
  a note is saved wasn't touched.
- **Left as it is:** at 320 px a saved note's header still has three rows, and the page there is 22 px wider than the
  screen, as before. No drawing goes below 360 px.
- **Checks:** `note-tools.spec.ts` (15), `notes-state.spec.ts` (5), `notes.replay.spec.ts` (16) and `overflow.spec.ts` (9)
  pass with one worker, `check:fast` and `check:conventions` exit 0. The full
  `npm run check` runs once for the briefs 114 to 118, and its result is in brief 118's outcome. Not run: the other browser
  specs, a real phone.
