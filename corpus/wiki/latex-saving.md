---
summary: How a file of a LaTeX project is saved (2026-12-23) — the version each save names with If-Match, the 412 that makes the editor ask, what happens to a file that was deleted, renamed or made twice, and the unsaved copies in localStorage with the text that "Load that text" and "Keep mine" set aside.
updated: 2026-12-23
---

# Saving a LaTeX file

`latex/LatexEditor.tsx` and `use-latex.ts` save the whole file 0.9 seconds after the last key. The next key tries again
after a failed save; nothing else does.

## Two texts of one file

Reading a file (`GET /latex/:id/files/*`) and saving one (`PUT`) both answer with its version in `X-File-Version`, which
is also the `ETag` of a read. A header of its own, because a proxy that compresses may change an `ETag`. A save names
the version its text was made from (2026-12-23):

| The save says | The server has | It answers |
|---|---|---|
| `If-Match: <version>` | that version | saves |
| `If-Match: <version>` | another text | 412 `FILE_CHANGED`, with that text and its version in `file` |
| `If-Match: <version>` | no such file | 412 `FILE_CHANGED`, `file: null` |
| `If-None-Match: *` (a new file) | a file of that name | 412 `FILE_CHANGED`, with its text and version |
| neither header | anything | saves, as an older web app does |

- **One turn per file.** The check and the write of one file run one at a time (`inTurn` in
  `features/latex/service.ts`), and the version in the answer is read from the file this save wrote, before it takes the
  old one's place.
- **Every save gets its own version.** It is the size and the time of the file, and the time moves on by a millisecond
  when the clock doesn't.
- **A file is whole or not there.** The text is written into `.atrium-build` and renamed into place. A temporary file
  beside the real one would be listed, zipped and compiled as a file of the project.

## What the editor does with a 412

- **It goes on by itself** when the text on the server is the one its own text was made from, or one it sent and got no
  answer for.
- **A file that is gone is written again** with what was typed: that text has no other place. A renamed file keeps its
  own text under its new name.
- **Otherwise it stops saving that file and asks.** "Load that text" shows the other text and keeps yours as a recovered
  copy. "Keep mine" saves over the other one and keeps that one as a copy, offered as "The text you replaced".
- **When another file is on the screen by then,** a line says which file it was. Opening it shows the other text and
  offers yours.

An editor with nothing unsaved reads the file again when the window gets the focus or the file is opened, and takes a
newer text without a word. Undo then starts from that text. A read that began before a save is dropped when the save is
answered.

## The unsaved copies

A 401 replaces the editor with the login page in place (D58), which unmounts it with whatever the last autosave did not
carry. So every unsaved edit is also copied to localStorage
([`lib/unsaved-stash.ts`](../../apps/web/src/lib/unsaved-stash.ts), 2026-10-19), one entry per file, keyed by account,
profile, project and path. While an older copy is still on offer, the entry carries it too (`before`), and it is offered
next. It carries three at most, and none where the browser has no room for them beside the newest text. The text that
"Load that text" or "Keep mine" sets aside is such a copy, so what is typed next is written over none. A save that lands
removes the copy of the text it saved. A file that gets another name takes its copies along.

Another profile that takes over closes the editor and keeps the copy ([profile-switch.md](profile-switch.md)); a save
refused after that shows nothing to the new person. Opening the file again as the same account and profile offers the
copy back ("Recovered unsaved changes", Restore or Discard, the shared `components/RecoveredBanner.tsx`), never
silently, because the server's text may be newer. Whenever an account signs in, `lib/auth.ts` deletes every copy that
belongs to another account.

[Notes](note-saving.md) follow the same rules with two differences: the copy goes to IndexedDB (a note can be 16 MiB,
past localStorage's limit), and every open editor has a copy of its own.
