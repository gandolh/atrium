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
