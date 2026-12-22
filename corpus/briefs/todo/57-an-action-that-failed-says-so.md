# Brief 57: An action that failed says so

**Depends on:** none.

**Builder:** Opus: one rule for every change the app makes.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

When a change can't be saved, Atrium says so and keeps what you typed.

Most changes in `apps/web/src/notes/NotesList.tsx` (67, 83, 186, 216-219, 242), `apps/web/src/latex/LatexList.tsx:31`
and `apps/web/src/library/LibraryHome.tsx:143` handle success only, and `apps/web/src/lib/query-client.ts` has no
general rule for errors. With the server away, "New note" does nothing. A folder's new name is lost, because its field
closes before the request is sent.

## Decisions

All settled. None is open.

- **One rule in `query-client.ts`:** a change that fails shows a short message, "Couldn't save. Try again.", or the
  server's own sentence where it has one.
- **A change that shows its own error opts out** with `meta: { handlesError: true }`, so nothing is said twice.
- **The rename field stays open with its text** until the server has answered.
- **No automatic retry.**

## Files you OWN

- `apps/web/src/lib/query-client.ts`, `apps/web/src/notes/NotesList.tsx`, `apps/web/src/latex/LatexList.tsx`, the
  places that opt out, and their tests

## Files you must NOT touch

- `apps/web/src/notes/use-notes.ts`: the note's own saving has its state on screen

## What to do

1. List every change and whether it shows its own error today.
2. Add the rule, mark the ones that opt out, and repair the rename field.

## Acceptance

- With a failing server, each change in the list shows exactly one message.
- `npm run check` exits 0. Deploy step: web only, the owner's.
