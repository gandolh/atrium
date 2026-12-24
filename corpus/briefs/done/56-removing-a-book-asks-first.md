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

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 56)". Needs the web deploy, the owner's.

- **A book and a note ask before they go,** with the brief's words in `ConfirmDialog` (the apostrophe is the curly one the
  folder's question already uses). Cancel puts the focus back on the cover or the note. After a delete it goes to the next
  one, or to the one before when the last went.
- **A third place deleted at once:** the reader's page for a converted copy whose file is gone. It now asks with the same
  question the reader's popover asks, "Delete the converted EPUB?". A failed delete is said in that question.
- **The Jukebox's songs asked already.** A test holds it now.
- **The tests are browser specs,** `removing.spec.ts` and `converted-copy.spec.ts`, so they are outside `npm run check`.
  The cover's and the note's failed on the web app before the change. The converted copy's step failed with the reader's
  page put back.
- The dialog was looked at over a cover and over a note at 390 and 1280 px.
