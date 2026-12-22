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

## Outcome (2026-12-22)

Built in the commit whose subject ends in "(brief 77)". Every opening of the editor has a random id, and its copy sits
under `[account, profile, note, editor]` in the same IndexedDB store. The rules are in
[the note kit page](../../wiki/note-kit.md#saving-which-the-host-does).

- **Copies from before this** have three parts in their key. They are read with the others, offered by their time, and
  deleted once they are restored and kept, or discarded. The replay writes one the old way, straight into the browser's
  store.
- **Two faults the replays found, fixed here.** A copy written while the page closes was lost with it: text typed right
  before leaving, with the server away, was kept 0 times in 12, and 12 times in 12 now that the store commits its
  transaction at once. And a copy stayed behind when the retry saved the note, so it was offered later over a newer text.
- **After one copy is answered the next is offered at once.** A second click within half a second is ignored, because
  the next copy's "Discard" is under the pointer.
- **The replay that timed out on the banner** wasn't slow. The save that a page sends while it closes slipped past
  Playwright's `route` and reached the server, so there was nothing to recover. The replays now refuse it in the page.
- **Checks:** both `test.fail()` lines are gone, and five replays are new. Four of them were seen to fail with their
  rule broken by hand. `verify-notes` runs clean: `Copies` is `"one an editor"` in the `today` configs, `today-copy` and
  `today-two-tabs` hold, and `Notes.copy-held-back.cfg` and `Notes.copy-cleared.cfg` keep the old value and break.
  The two that hold run with fewer texts and failures than before, to finish within the runner's two minutes. The old
  value still breaks at that size.
- **No Node test for the store:** Node has no IndexedDB, and a fake one would be a new dependency. The replays use the
  browser's own.
- **Deploy:** web only, the owner's.
