# Brief 77: Every open note keeps its own unsaved copy

**Depends on:** none. Briefs 58, 66 and 76 change the same editor.

**Builder:** Opus: the order of writing, offering and clearing a copy decides whether text is lost.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55. The paths came out of its checked model of a note (`.claude/skills/verify-notes`) and
were seen in a browser the same day. Line numbers are from that day.

## Context

While the server is away, the browser keeps a copy of what you typed in a note and offers it when you come back. There
is one place for that copy per note (`apps/web/src/lib/unsaved-stash.ts`, `noteKey`), and text is lost in two ways.

- **While "Recovered unsaved changes" is on the screen, nothing you type is kept.** The editor leaves the old copy
  alone until you choose (`NoteEditor.tsx`, `copying`). Type on, lose the network and close the page, and the new text
  is gone. This is a likely moment for it: the banner is there because a save failed a short while ago.
- **A second tab clears the first tab's copy.** The first tab couldn't save and was closed. The second tab, open on
  the same note, saves something else, and the good save deletes the copy.

"Discard" has the same fault: it deletes whatever is in the place by then, also a newer copy from another tab.

## Decisions

All settled. None is open. The model holds with them (`Notes.fixed.cfg`), and breaks with one place per note
(`Notes.one-copy.cfg`).

- **Every opening of the editor has its own place:** the key gets a fourth part, a random id made when the editor
  opens. The copies that are there today have three parts and are still found.
- **An editor writes its copy with every save that has something unsaved,** with or without a banner. After a good save
  with nothing unsaved it deletes its own copy and no other.
- **On opening, all copies of the note are read.** One that says the same as the note is deleted. The newest of the
  others is offered, one at a time.
- **"Restore them" leaves the restored copy where it is until the editor has written its own,** then deletes it. A stop
  between the two would lose it otherwise.
- **"Discard" deletes the copy on the screen only if it is still the same one** (compare `at`).

## Files you OWN

- `apps/web/src/lib/unsaved-stash.ts`, the half for notes, and its test
- `apps/web/src/notes/NoteEditor.tsx`
- `apps/web/e2e/notes.replay.spec.ts`, the tests "text typed while a recovered copy is on offer is kept in the
  browser" and "a second tab leaves the first one's unsaved copy alone"
- `.claude/skills/verify-notes/`

## Files you must NOT touch

- The half for LaTeX in `unsaved-stash.ts`, `apps/web/src/latex/`
- `apps/web/src/notes/use-notes.ts`

## What to do

1. Run the two tests. Each ends at `test.fail()`, so it passes while the bug is there.
2. Change the store: write and delete by editor, read all copies of a note. Test it with a copy of the old shape in it.
3. Change the editor by the decisions above. Remove `test.fail()` from both tests.
4. Follow "When a finding is fixed" in the skill: `Copies` becomes `"one an editor"` in the `today` configs.

## Acceptance

- Both tests pass without `test.fail()`, and so do the ones in `apps/web/e2e/notes-state.spec.ts`.
- With two copies of one note, both are offered, the newest first.
- `node vendor/house-style/bin/check-models.mjs run verify-notes` is clean. `npm run check` exits 0. Deploy step: web
  only, the owner's.
