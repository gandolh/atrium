# Brief 78: An old tab doesn't replace a newer note

**Depends on:** 77. "Load that text" puts your text in a copy of its own, and with one place per note the next letter
overwrites it.

**Builder:** Opus: a refused save must never lose either text.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55. The path came out of its checked model of a note (`.claude/skills/verify-notes`), and was
replayed on the server and in a browser the same day. Line numbers are from that day.

## Context

A note left open on the laptop replaces everything you wrote on the phone since, with the first letter you type in it.
Nothing says so, and there are no old versions to go back to.

A save doesn't say which text it was made from, and the server takes what comes
(`apps/api/src/features/notes/store.ts`, `updateNote`).

It doesn't need a tab from yesterday. A note opened again within five minutes shows the text react-query kept, and the
editor takes its text only once. What another device wrote in those minutes isn't on the screen, and the next stroke
deletes it.

Brief 67 has the same fault for LaTeX files. The words and the answer are the same here.

## Decisions

All settled. None is open. The model holds with all of them (`Notes.fixed.cfg`), and each half below breaks it.

- **A save names the version it was made from:** `If-Match` with the `updatedAt` of the text on the screen, in quotes.
  That is not `query.data.updatedAt`, which is already the newer one after a refetch (`Notes.from-query.cfg`).
- **The version is part of the `WHERE` of the `UPDATE`.** A `SELECT` before it leaves room for another save
  (`Notes.looks-first.cfg`). A save without the header works as today.
- **The new `updated_at` is always later than the one it replaces,** by a millisecond if the clock says otherwise.
- **The answer is the row this save wrote** (`RETURNING`), not a second `SELECT`. `saveNote` reads again today, and can
  answer with somebody else's text as yours (`Notes.reads-again.cfg`).
- **Another version answers 412** with `NOTE_CHANGED` and the note the server has. Nothing is changed.
- **On 412 the page first looks whether that note is its own.** A save can be stored while its answer is lost, and the
  next one is then refused because of your own text. The page compares with the text it was made from, the one it just
  sent, and every one it sent since the last answer, not only the last (`Notes.knows-the-last.cfg`). If it is one of
  them, it takes the version and saves again without a word.
- **Otherwise it stops saving and asks,** in the style of `RecoveredBanner`: "This note was changed somewhere else."
  with "Load that text" and "Keep mine". The typed text goes to the browser's copy at once.
  - "Load that text" shows the other text. Yours stays as a recovered copy, and the editor gets a new place for the
    copies that follow.
  - "Keep mine" saves over the other one, with its version.
- **An editor with nothing unsaved takes a newer text** when the query brings one, without a word.
- **A page that is closing can't ask.** Its text stays in the browser's copy and is offered the next time.

## Files you OWN

- `apps/api/src/features/notes/routes.ts`, `service.ts`, `store.ts`, and `apps/api/test/notes.replay.test.ts`
- `apps/web/src/notes/notes-api.ts`, `use-notes.ts`, `NoteEditor.tsx`
- `apps/web/e2e/notes.replay.spec.ts`, the test "a note opened again within five minutes keeps what another device
  wrote meanwhile"
- `.claude/skills/verify-notes/`

## Files you must NOT touch

- `apps/web/src/latex/`, `apps/api/src/features/latex/`

## What to do

1. The server first. `notes.replay.test.ts` sends `If-Match` already. Remove its `expectFailure`, and add: a save
   without the header, two saves in one millisecond, and what the 412 carries.
2. Carry the version through `useNoteAutosave`: it belongs to the text on the screen and moves with each answer.
3. Add the look for the page's own text, then the banner, then the newer text without a word.
4. Follow "When a finding is fixed" in the skill, for `ServerChecks`, `MadeFrom`, `Answers`, `Recognises` and
   `TakesNewer`.

## Acceptance

- Two browsers with one note: a line typed in the first appears in the second when that window gets the focus.
- With unsaved text in both, neither text is lost, whichever button is pressed.
- A save whose answer is lost is followed by a good one, with no banner.
- Ten seconds of steady writing in one tab never shows the banner.
- `node vendor/house-style/bin/check-models.mjs run verify-notes` is clean. `npm run check` exits 0. Deploy step: the
  API, then the web app, the owner's.

## Outcome (2026-12-22)

Built in the commit whose subject ends in "(brief 78)", as decided. How it works now is in
[the page on saving a note](../../wiki/note-saving.md).

- **Server:** `If-Match` is part of the `UPDATE`'s `WHERE`, the answer is its `RETURNING` row, and `updated_at` moves on
  by a millisecond when the clock doesn't. A 412 carries `{ error: "NOTE_CHANGED", note }`. A note that is gone is still
  a 404.
- **Page:** `use-notes.ts` holds the note the screen was made from and every text sent without an answer.
  `same-note.ts` compares two texts the way the server stores them. The question is its own component,
  `ChangedElsewhereBanner`, with the subject as a prop, so brief 67 can show it for a file.
- **Added beside the decisions:**
  - Undo starts again from a text that came from elsewhere (`loadPages` in the note kit). It would have taken the other
    device's text off the page and saved that.
  - The page also asks for the note when the window gets the focus. react-query only does so when a tab becomes visible,
    which two windows side by side never do.
  - While the page asks, what you type goes on into the browser's copy, and the Save button's line says "Not saved"
    without "retrying".
  - A recovered copy that says the same as a newer text goes from the screen when that text comes.
- **Checks:** the server replay lost its `expectFailure` and has five new tests. The browser replays cover each line of
  the acceptance, and four of them were seen to fail with their rule broken by hand. `verify-notes` runs clean with the
  fixed values in every `today` config, and `Notes.last-save-wins.cfg` keeps the old one and breaks.
- **Deploy:** the API, then the web app, the owner's. The web app alone changes nothing on an old API, which ignores the
  header.
