# Brief 67: A LaTeX file changed elsewhere is not overwritten

**Depends on:** none. Brief 55 looks at the same question for notes and files its own brief.

**Builder:** Opus: a refused save must never lose either text.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A LaTeX project left open in a tab silently replaces what was written on another device since. One letter typed in the
old tab is enough.

The editor loads a file once and never asks again (`staleTime: Infinity`, `apps/web/src/latex/use-latex.ts:89-99`),
not even when the window gets the focus back. It saves the whole file 900 ms after a keystroke. The server writes what
comes (`apps/api/src/features/latex/routes.ts:263-264`) and nobody says which text the save was made from. There are
no versions of a draft, so the other text is gone. In a browser on 2026-12-22, a line written on a second device was
gone from the server two seconds after one letter in the first tab.

`GET /latex/:id/files/*` already sends an `ETag` made of the size and the time of the last change
(`apps/api/src/features/latex/service.ts:220`).

## Decisions

All settled. None is open.

- **The save says what it was made from:** `If-Match` with the version of the text the editor started from. A
  different file on the server answers 412 with `FILE_CHANGED` and changes nothing. A save without the header works as
  today.
- **Reading and saving a file also answer with `X-File-Version`,** the same value as the `ETag`, because a proxy that
  compresses may change an `ETag`. The next save sends the value of the last answer. The check and the write of one
  file run one at a time.
- **An editor with nothing unsaved asks again when the window gets the focus,** and takes a newer text without a word.
- **An editor with something unsaved, on 412, stops saving that file and shows a banner** in the style of
  `RecoveredBanner`: "This file was changed somewhere else." with "Load that text" and "Keep mine". The typed text
  goes to the stash at once. "Load that text" leaves it there, "Keep mine" saves over the newer one.
- **The write goes through `writeAtomic`,** which the compile already uses, so a stop in the middle of a save leaves
  the old file whole.

## Files you OWN

- `apps/api/src/features/latex/routes.ts`, `service.ts`, and a new test beside `apps/api/test/latex-compile.test.ts`
- `apps/web/src/latex/latex-api.ts`, `use-latex.ts`, `LatexEditor.tsx`

## Files you must NOT touch

- The compile and the publish, `apps/web/src/notes/`

## What to do

1. Test the server first: two saves from one text, the second gets 412 and the first one's text is still there.
2. Carry the tag through the query and the mutation.
3. Add the refresh on focus, then the banner.

## Acceptance

- Two browsers with one project: a line typed in the first appears in the second when that window gets the focus.
- With unsaved text in both, neither text is lost, whichever button is pressed.
- Ten seconds of steady typing in one tab never shows the banner.
- `npm run check` exits 0. Deploy step: the API, then the web app, the owner's.

## Added 2026-12-22 by brief 55

Brief 55 modelled the same protocol for notes (`.claude/skills/verify-notes`). Three things in it decide whether this
one keeps its promise that neither text is lost. They were read in the LaTeX code, not run there.

- **"Load that text" can't leave the typed text in the stash as it is.** The stash has one place per file, and the next
  letter typed in the loaded text is written over it (`apps/web/src/latex/LatexEditor.tsx:137-141`). With a recovered
  banner on the screen the opposite happens: the old copy stays and what is typed next is kept nowhere. The text that
  was set aside needs a place of its own until it is restored or discarded. Brief 77 does this for notes.
- **A 412 can come from the page's own save,** when that one was stored and its answer was lost. The page compares the
  text on the server with every text it sent since the last answer, and goes on without the banner when it is one of
  them. Otherwise it asks about its own words.
- **The version in the answer is the one this save wrote.** Read it in the same turn as the write. Read later, it can be
  another save's, and the next save then replaces that text without asking.

## Outcome (2026-12-23)

Built in the commit whose subject ends in "(brief 67)". How it works now is in
[latex-saving.md](../../wiki/latex-saving.md).

- **Server:** `PUT /latex/:id/files/*` takes `If-Match`, answers with `X-File-Version`, and refuses another version with
  412 `{ error: "FILE_CHANGED", message, file: { version, text } }`. The check and the write of one file run one at a
  time, and the version in the answer is read from the file this save wrote. Two saves in one tick of the clock get two
  versions.
- **Editor:** each opened text holds the version it was made from and what was sent without an answer. The banner is
  the one notes have, `ChangedElsewhereBanner`.
- **"Load that text"** puts the typed text on offer as a recovered copy. What is typed next is stored on top of it, with
  the set-aside text in `before`, so the next letter no longer writes over it, and a save leaves it there until it is
  restored or discarded.
- **Added beside the decisions:**
  - "Keep mine" keeps the text it saves over in the browser too, offered as "The text you replaced", because the
    acceptance says neither text is lost, whichever button is pressed.
  - Every open editor has its own unsaved copy, as notes have. With one per file, a good save in a second tab deleted
    the refused text of the first.
  - A new file is only made where none is (`If-None-Match: *`). Two tabs that made one name emptied each other's file.
  - A file that was deleted or renamed elsewhere is written again with what was typed, as before this brief.
  - Undo starts again from a text that came from the server (`SourceEditor.tsx`). It would have taken the other
    device's line off the page and saved that.
  - A save that is refused after another file was opened says so in a line.
- **Changed against the brief:** the write doesn't go through `writeAtomic`. That one puts `main.tex.tmp` beside the
  file, where the list of files and a compile take it for a file of the project; a test showed both. The text is
  written into the compiler's folder and renamed into place, so a stop leaves the old file whole all the same.
- Tests: `apps/api/test/latex-save.test.ts`, `unsaved-stash.test.ts`, and the second half of `apps/web/e2e/latex.spec.ts`,
  which needs a running server.
- `verify-notes` covers `unsaved-stash.ts`. None of the notes' steps changed, so its record was only confirmed again.
- **Left open:** typing in a file, opening another one and coming back before the save is answered shows the old text
  for that moment. Typed into right then, the editor asks about its own words; nothing is lost.
- **Deploy:** the API, then the web app, the owner's. A new page with an old API saves as before this brief.
