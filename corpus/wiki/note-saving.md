---
summary: How a note is saved (2026-12-22) — the autosave's timing, the version each save names with If-Match and the 412 that makes the page ask, the unsaved copies in IndexedDB and when each is offered or deleted, and the checked model (verify-notes) that holds with it.
updated: 2026-12-23
---

# Saving a note

`notes/use-notes.ts` and `NoteEditor.tsx` save a second after the last change, try again every ten seconds, and keep an
unsaved copy in the browser.

## Two texts of one note

A save names the version it was made from (2026-12-22): `PATCH /notes/:id` with `If-Match: "<updatedAt>"`, the
`updatedAt` of the text on the screen and not of the last one read. The version is part of the `UPDATE`'s `WHERE`, and
each save gets a later `updatedAt` than the one it replaces. Another version answers 412 with
`{ error: "NOTE_CHANGED", note }` and changes nothing. A save without the header is taken as it comes. On a 412 the page
goes on by itself when that note is a text it sent and got no answer for. Otherwise it stops saving and asks: "Load that
text" shows the other one, keeps yours as a recovered copy and gives the editor a new place for its copies, and "Keep
mine" saves over the other one. An editor with nothing unsaved takes a newer text without a word, and Undo then doesn't
go back past it (`loadPages` in the [note kit](note-kit.md)).

## The unsaved copies

Each opening of the editor has its own copy (2026-12-22): IndexedDB `atrium-unsaved`, store `notes`, under
`[account, profile, note, editor]`, where the last part is a random id. Copies from before that have three parts and are
read too. An editor writes and clears only its own. On opening, a copy that says the same as the note is deleted, and
the others are offered one after the other, the newest first. "Restore them" deletes the restored copy once the
editor has written its own, and "Discard" leaves a copy that changed after it was offered.

When another profile takes over, here or in another tab, the note closes: the copy is written and nothing is sent, also
not a save that was waiting ([profile-switch.md](profile-switch.md)).

## The checked model

The [verify-notes](../../.claude/skills/verify-notes/SKILL.md) skill is a checked model of this page, and it holds with the
code of 2026-12-22. It found the faults that briefs 76 to 78 fixed: a title typed back that read as saved, an unsaved
copy lost under the banner or in a second tab, and an old tab that replaced newer text. Replaying its paths also showed
that going back to another note could show and overwrite the wrong one (brief 75).
