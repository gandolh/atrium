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
