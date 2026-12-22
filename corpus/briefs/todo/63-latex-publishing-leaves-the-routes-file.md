# Brief 63: LaTeX publishing leaves the routes file

**Depends on:** none.

**Builder:** Opus: about 160 lines with a rollback by hand.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

`apps/api/src/features/latex/routes.ts` has 718 lines. Two of its handlers hold whole procedures, which move to a
service.

Publishing (539-662) and deleting a version (681-716) write several files and rows and undo them by hand when one step
fails. They sit between the plain routes for projects and files, and only a request can test them. The house rules
want thin handlers and warn past 400 lines.

## Decisions

All settled. None is open.

- **Both go to `apps/api/src/features/latex/publish.service.ts`.** Each returns a result, and the handler turns it
  into the status and body of today.
- **A pure move.** The order of the steps and the rollback stay. What looks wrong on the way goes into the outcome
  note.

## Files you OWN

- `apps/api/src/features/latex/routes.ts`, the new file and its tests

## Files you must NOT touch

- `apps/api/src/features/latex/compile.service.ts`

## What to do

1. Write tests through the routes first: a publish, a second version, a failure in each step, a version deleted.
2. Move.

## Acceptance

- Those tests pass before and after, unchanged. `routes.ts` is under 560 lines.
- `npm run check` exits 0. Deploy step: the API with the next change, the owner's.
