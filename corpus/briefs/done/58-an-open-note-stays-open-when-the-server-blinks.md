# Brief 58: An open note stays open when the server blinks

**Depends on:** none.

**Builder:** Sonnet: two conditions.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

You have a note open while the server restarts. The note stays on screen.

Both editors read their document again when the window gets the focus, and the LaTeX one also every 5 seconds while it
compiles. When that fails, the query's status is "error" although the data is still there.
`apps/web/src/notes/NoteEditor.tsx:282-298` and `apps/web/src/latex/LatexEditor.tsx:451` then draw the error page, and
the editor is taken off the screen. LaTeX even says "Project not found. It may have been deleted", which is false.

The other half: when a note's first load fails, the page says "Opening note…" for ever, because the check for "loaded"
comes before the one for the error.

## Decisions

All settled. None is open.

- **The error page shows only when there is no document.**
- **A failed first load shows it, with "Try again".**
- **LaTeX says "not found" only for a 404.** Otherwise it says that the server didn't answer.

## Files you OWN

- `apps/web/src/notes/NoteEditor.tsx`, `apps/web/src/latex/LatexEditor.tsx` and their tests

## Files you must NOT touch

- `apps/web/src/notes/use-notes.ts`, `apps/web/src/lib/query-client.ts`

## What to do

1. Test each editor three ways: first load fails, second load fails, 404.
2. Change the order of the checks.

## Acceptance

- After a failed second load the editor, its text and the cursor are as before.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Done. The commit ending in "(brief 58)".

- Both editors draw the error page only when they have no document. A first load that fails says so, with "Try again".
- LaTeX says "Project not found" only for a 404, and "The server didn't answer" for anything else.
- The same rule for two more places in the LaTeX editor: the file tree and the open file's notice no longer replace what
  is already there when a later load fails.
- A note that is too large to save now says "Not saved, too large". It said "retrying", which never succeeds.
- Tests: `apps/web/e2e/open-document.spec.ts` walks each editor through a failed first load, a failed second load and a
  404. It needs a running server, like the other browser tests. Six of its seven failed on the code from before; the
  seventh, a gone LaTeX project, was already right.
- **Deploy:** web only, the owner's.
