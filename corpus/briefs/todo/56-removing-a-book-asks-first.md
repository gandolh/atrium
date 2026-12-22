# Brief 56: Removing a book asks first

**Depends on:** none.

**Builder:** Sonnet: a dialog the app already has.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

"Remove" in the menu of a book's cover deletes the book for the whole household. It asks first, as every other delete
in Atrium does.

`apps/web/src/library/CoverCard.tsx:210-221` and `apps/web/src/library/LibraryHome.tsx:143` call the delete at once.
The server removes the row, the file, the cover, the converted copy and the published versions
(`apps/api/src/features/library/service.ts:216-247`), and there is no undo. Folders, LaTeX projects and Jukebox songs
all ask.

A single note doesn't either: "Delete" in its menu deletes it at once (`apps/web/src/notes/NotesList.tsx:242,584`). Seen
in a browser on 2026-12-22: no dialog, and the note was gone.

## Decisions

All settled. None is open.

- **Use `ConfirmDialog`** with the book's title: "Remove “Title” from the library? Its file is deleted for everyone."
- **A note asks in the same way:** "Delete “Title”? This can't be undone."
- **"Remove offline copy" stays one tap.** It can be downloaded again.
- **The focus returns to the cover** after Cancel, and to the next cover after a delete.

## Files you OWN

- `apps/web/src/library/LibraryHome.tsx`, `apps/web/src/library/CoverCard.tsx`, `apps/web/src/notes/NotesList.tsx` (the
  note's delete only) and their tests

## Files you must NOT touch

- `apps/api/`

## What to do

1. Look for every other place that deletes a book or a note.
2. Ask in each of them, and test Cancel and Remove.

## Acceptance

- No request is sent before "Remove" or "Delete" in the dialog.
- `npm run check` exits 0. Deploy step: web only, the owner's.
