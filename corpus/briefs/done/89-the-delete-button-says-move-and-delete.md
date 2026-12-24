# Brief 89: The delete button says "Move & delete"

**Depends on:** 72, which made the dialog name notes and LaTeX projects.

**Builder:** Sonnet: one label and its test.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from the owner's answer of that day.

## Context

When a profile that still has work is deleted, the dialog says what moves to the default profile, and its button
names one kind: "Move notes & delete" when there are notes, also when LaTeX projects move with them, and "Move
projects & delete" when there are only projects (`apps/web/src/profiles/ManageProfiles.tsx`, `deleteLabel`). The
sentence above the button already names both, with their counts.

## Decisions

All settled. None is open.

- **The button reads "Move & delete" whenever something moves,** whatever it is. The owner chose these words on
  2026-12-24.
- **"Delete" stays** for a profile with nothing to move, and "Deleting…" while it runs.
- **The sentence above it doesn't change.**

## Files you OWN

- `apps/web/src/profiles/ManageProfiles.tsx` (`deleteLabel`), and the test beside it or a new one

## Files you must NOT touch

- `MovedToDefault.tsx`, the API

## What to do

1. A test first, seen to fail: notes only, projects only and both each give "Move & delete", and nothing to move
   gives "Delete".
2. Change the label.

## Acceptance

- The three cases read "Move & delete".
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 89)". Web only.

- **The label:** before, "Move notes & delete" with notes (also when projects moved with them) and "Move projects &
  delete" with projects alone. Now "Move & delete" for all three. "Delete" and "Deleting…" are as they were.
- **The test is a browser spec,** `apps/web/e2e/profile-delete.spec.ts`, because this repo's other tests of a dialog's
  buttons are browser specs, and the label shows only after the server has refused the first press. No function was
  exported for a test. It makes a second profile through the API with a note, a LaTeX project, both or nothing, opens
  the dialog and presses the button. `npm run check` doesn't run browser specs: it needs a running app.
- **Seen to fail:** on the old label the three "Move & delete" cases fail and the fourth passes. With "Move & delete"
  written for every case, all four fail, since each first expects "Delete".
- **Looked at** at 390 px wide in the light theme, with an invented profile: the button is 115 px wide (154 before), its
  text whole, on one row with "Cancel".

**Checks run:** `npm run check` exit 0; the new spec, 4 passed, against a scratch copy with invented people.
**Checks skipped:** the other browser specs; the dialog in sepia and dark, since only the words changed. **Owner steps:**
`node cli.ts atrium deploy` from vps-deploy.
