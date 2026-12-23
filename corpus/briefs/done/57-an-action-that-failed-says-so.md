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

Two messages say the wrong thing. A file of 51 MB is refused with a reason, and Home says "Upload failed: … Is the API
running? Try again." (`LibraryHome.tsx:217-224`). And when a list can't be loaded, Home, Notes and LaTeX say "The API may
be offline. Start it with npm run dev and refresh." (`LibraryHome.tsx:270`, `NotesList.tsx:137`, `LatexList.tsx:67`).
Nobody in a household can do that.

## Decisions

All settled. None is open.

- **One rule in `query-client.ts`:** a change that fails shows a short message, "Couldn't save. Try again.", or the
  server's own sentence where it has one.
- **A change that shows its own error opts out** with `meta: { handlesError: true }`, so nothing is said twice.
- **The rename field stays open with its text** until the server has answered.
- **A refused upload shows the server's own sentence** next to the file's name. Without an answer it says "The server
  didn't answer. Try again."
- **A list that can't be loaded says** "The server didn't answer. Try again in a moment.", with the button that is there.
- **No automatic retry.**

## Files you OWN

- `apps/web/src/lib/query-client.ts`, `apps/web/src/notes/NotesList.tsx`, `apps/web/src/latex/LatexList.tsx`,
  `apps/web/src/library/LibraryHome.tsx` with its upload queue, the places that opt out, and their tests

## Files you must NOT touch

- `apps/web/src/notes/use-notes.ts`: the note's own saving has its state on screen

## What to do

1. List every change and whether it shows its own error today.
2. Add the rule, mark the ones that opt out, and repair the rename field.

## Acceptance

- With a failing server, each change in the list shows exactly one message.
- A file over the limit shows the limit, and no page names a command.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Built in the commit whose subject ends in "(brief 57)". The rule is a line in the checklist of
[design.md](../../wiki/design.md).

- **The rule** is a `MutationCache` in `query-client.ts`. A change that fails shows one message, the server's own
  sentence or "Couldn't save. Try again." The next failure takes its place, and it goes once a change is saved. A change
  that was on its way when the session ended or another profile took over says nothing: the screen shows that already.
- **Without a network a change fails at once** (`networkMode: "always"`). It was held back before and made hours later,
  when the network came back. The one that still waits is the LaTeX editor's own saving, which says "Saving…" and
  keeps a copy.
- **The changes, and what a failure says:**

| Change | Before | Now |
|---|---|---|
| New note, delete a note, move a note, move a folder | nothing | the message |
| New folder, rename a folder | nothing, and the typed name was lost | the message, and the field stays open with its text |
| Delete a folder | in its question; nothing for an empty folder | the same; the message for an empty one |
| New LaTeX project | nothing | the message |
| Delete a LaTeX project; everything in the LaTeX editor; publish | its own | its own |
| Delete an item on Home | nothing | the message |
| Upload, on Home and in the Jukebox | the name and "Is the API running?"; only the name in the Jukebox | the name and the server's sentence, or "The server didn't answer. Try again." |
| Convert and its cancel, open or delete a version, Look up, import from Discover, everything in the Jukebox, "Add to queue" on a cover | its own | its own |

- **Not changes of the query library,** and left as they are: the profiles, the account settings and sign-in show their
  own errors, and a note, the reading place and the preferences are kept in the browser and sent again.
- **Touched beside the list of files:** one line in `notes/use-notes.ts` on deleting a folder, which opts out because its
  question shows the error. The note's own saving isn't touched. The Jukebox no longer says "The API may be offline."
- Test: `apps/web/e2e/failed-change.spec.ts`, which needs a running server.
- **Left open:** the server's sentence for a file over the limit doesn't name the limit in MB ("File exceeds the upload
  size limit."). That is a line in the API.
- **Deploy:** web only, the owner's.
