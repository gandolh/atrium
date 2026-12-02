# Brief 29: LaTeX file rows get an always-visible ⋮ menu, the editor's Download and Publish share one Export menu, and Publish is called "Save to gallery"

**Depends on:** 19 (the shared `DotsIcon`), 20 (the `ConfirmDialog`), 26 (the list's row menu), 27 (the same file).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Openning a latex page, the buttons of main, rename and delete should be always visible
under a 3 vertical points icon like a see more button. [...] Download and publish button should have a background.
[...] On topbar, i would like download and publish (renamed to save to gallery) be under a dropdown. Also in that
dropdown there should be a settings button which opens a modal. There you can choose to autocompille. Or you might do
the compille button auto-compille section like they do in overleaf."

What the editor does today:

- In the file tree ([LatexFileTree.tsx](../../../apps/web/src/latex/LatexFileTree.tsx), `FileRow`) the row's actions
  "Main", "Rename" and "Delete" are hidden on desktop until the row is hovered or focused
  (`md:hidden md:group-hover:flex`); Delete turns into an inline "Delete? / No". The open file is marked with a 2 px
  accent stripe on the left (`border-l-2`) as well as a raised fill, bold text and `aria-current`.
- The header row of [LatexEditor.tsx](../../../apps/web/src/latex/LatexEditor.tsx) holds, after the title and the save
  state: Compile, a "Download" menu ([DownloadMenu.tsx](../../../apps/web/src/latex/DownloadMenu.tsx), an outline
  without a fill) and the "Publish" button that opens
  [PublishDialog.tsx](../../../apps/web/src/latex/PublishDialog.tsx).
- "Publish" shows in the dialog's title, body, buttons and messages, and in the LaTeX list's empty state
  ([LatexList.tsx](../../../apps/web/src/latex/LatexList.tsx)). Two API messages say it too and reach the screen
  through `latexErrorMessage` (which shows a body's `message`): `COMPILE_FAILED` on publish ("This document does not
  compile, so there is nothing to publish. Fix the errors in the log and publish again.") and `PUBLISH_RACED` ("Another
  publish of this project finished first. Publish again to add your version to it.") in
  [routes.ts](../../../apps/api/src/features/latex/routes.ts). No test pins either string.

Rows of `corpus/todos/unslop-the-ui.md` this brief applies, cited by their strings: the file tree's `border-l-2`
stripe for the open file (look row), "existing library entry — it will not create a second card." and "Nothing was
published — try" (PublishDialog), and "to start writing — a draft that lives only here until you publish it."
(LatexList); their proposed wording is merged with the rename below.

## Decisions

All settled. None of them is open.

- **File rows**: one ⋮ (`DotsIcon`, "More actions for <file>") at the right end of every row, always visible, on
  desktop and phone. Its menu: **Make main file** (only for a text file that is not already the main one), **Rename**,
  **Delete** (danger). Delete asks in the `ConfirmDialog` ("Delete <file>?", "It can't be undone.") instead of the
  cramped inline step. The "main" badge stays. The open file loses its stripe; the raised fill, bold name and
  `aria-current` already mark it (the unslop row).
- **One Export menu in the header** in place of the Download menu and the Publish button: a button with the secondary
  look (`BUTTON`: outline on `paper-raised`, which is the background the owner asked for), the word "Export" and a
  chevron. Its menu: **Download source (.zip)**, **Download PDF** (disabled with today's reason until a compile), a
  separator, **Save to gallery…**, which opens the dialog. Controller's call (owner may overrule): the label "Export";
  the alternatives were a ⋮ icon like the rows, or "File".
- **No Settings item.** The editor has no setting besides auto compile, and brief 30 puts that switch in the Recompile
  button's own menu, as Overleaf does; a modal holding one switch would be a detour. If a second editor setting
  appears later, that brief adds Settings to this menu.
- **"Publish" becomes "Save to gallery" wherever the UI shows it**: the dialog's title ("Save “<title>” to the
  gallery?", "Save a new version of “<title>” to the gallery?"), its body, its buttons ("Save to gallery", "Saving…"),
  its done line ("Saved to the gallery as version 2 of …"), its errors ("This document doesn't compile, so there's
  nothing to save. Fix these first, then try again.", "Couldn't save this project to the gallery. Try again.", "Your
  latest changes couldn't be saved, so this would save an older draft. Nothing was saved. Try again."), and the list's
  empty state ("Create your first project to start writing. A draft lives only here until you save it to the
  gallery."), and the two API messages ("This document does not compile, so there is nothing to save to the gallery.
  Fix the errors in the log and try again." and "Another save of this project to the gallery finished first. Save
  again to add your version to it."). Code names (`publish`, `PublishDialog`, the API route, the error codes) stay. The glossary's "published document" entry
  gains the UI label. Note for the owner: the rest of the UI calls this place "Library"; the controller kept the owner's
  word "gallery".
- **The dialog opens from the menu**: `PublishDialog` takes `open` and `onOpenChange` instead of rendering its own
  trigger. It keeps flushing the draft first and keeps its compile-failure list (which renders `DiagnosticsPanel`;
  brief 31 must keep that working).
- **`DownloadMenu.tsx`** goes if nothing uses it any more after this and brief 26.

## Files you OWN

- `apps/web/src/latex/LatexFileTree.tsx` (the file row), `apps/web/src/latex/LatexEditor.tsx` (the header),
  `apps/web/src/latex/PublishDialog.tsx`, `apps/web/src/latex/LatexList.tsx` (the empty state's words),
  `apps/web/src/latex/DownloadMenu.tsx` (removal), a new `apps/web/src/latex/ExportMenu.tsx`
- `apps/api/src/features/latex/routes.ts` (the two message strings only)
- `corpus/todos/unslop-the-ui.md` (its rows for this brief are marked promoted; add "done" to them at closeout), `corpus/`: the outcome, `log.md`,
  `wiki/latex.md`, the entry in `wiki/glossary-authoring.md`

## Files you must NOT touch

- The compile button (brief 30), `DiagnosticsPanel.tsx` (brief 31), the preview (brief 28), the API beyond the two
  strings.

## Steps

1. Before shots of an open project (tree with three files, one binary) at 1280x800 light and 390x844 dark into
   `corpus/verify/<date>-latex-menus/`.
2. The file row menu and its confirm; the stripe out.
3. The Export menu, the controlled dialog and the renamed strings.
4. In the dev app: make a file main, rename it, delete one (cancel, then confirm), download both, save to the gallery
   (first time and a new version), and a save that fails to compile.
5. After shots, plus each menu open.
6. Update `wiki/latex.md` (the header's menus, the file-row menu) and the glossary entry.

## Acceptance

- [ ] Every file row shows a ⋮ at rest, with Make main file only where it applies.
- [ ] The header has one Export button with a fill; its menu holds the two downloads and Save to gallery.
- [ ] No string the UI shows says "publish": grep `apps/web/src/` and the API's `message` strings in
      `apps/api/src/features/latex/` (the strings, not the code names).
- [ ] Light, sepia and dark checked; 44 px targets on a phone.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout (two API messages change with the web).

## Owner decisions

- Asked 2026-12-02 (owner): Main, Rename and Delete under an always-visible ⋮; Download and Publish under one
  dropdown with a background; Publish renamed "Save to gallery"; a Settings modal for auto compile, or Overleaf's
  compile-button menu instead. The label "Export", the confirm dialog for a file, leaving Settings out (auto compile goes
  to the compile button, brief 30) and the dialog's wording are the controller's calls.

## Outcome

Built 2026-12-02. Code in `apps/web/src/latex/` (`ExportMenu.tsx` new, `DownloadMenu.tsx` removed, `LatexFileTree.tsx`,
`LatexEditor.tsx`, `PublishDialog.tsx`, `LatexList.tsx`) and the strings in `apps/api/src/features/latex/`. Shots in
`verify/2026-12-02-latex-menus/`: before and after at 1280x800 Light and 390x844 Dark; after also Sepia and Dark at
1280 and Light and Sepia at 390; the row menu and the Export menu open in each; the delete confirm, the dialog, the
done line and the compile-failure list.

- **File rows.** Every row ends in a ⋮ ("More actions for <file>", 36 px, 44 px under 820 px wide) with Make main
  file (text files that are not main), Rename (still the inline path field) and Delete (danger, `ConfirmDialog`
  "Delete <file>?" / "It can't be undone."). The accent stripe is gone; the "main" badge stays.
- **Export.** One `BUTTON` (outline on `paper-raised`) with a chevron: Download source (.zip), Download PDF (disabled
  until a compile), a separator, Save to gallery…. `PublishDialog` takes `open`/`onOpenChange`; the editor owns the
  state. Menu items are 44 px tall under 820 px. At 390 px the title stays readable on the first header row, with
  Compile and Export on the second.
- **Words.** "Publish" is "Save to gallery" in the dialog, the list's empty state and the two API messages. Besides
  the brief's list, `service.ts` also said "included in a published version" in the too-deep-path message, now
  "included in a version saved to the gallery" (the acceptance grep covers that folder). The success title is "Saved"
  because the body already says "Saved to the gallery as version N of …". The glossary entry carries the UI label.
- **Walked in the dev app:** Make main (not offered on the main file or the PNG), Rename, Delete (cancel, then
  confirm), both downloads, first save, a new version, and a save of a document that doesn't compile.
- **Owner step:** `node cli.ts atrium all` (two API messages changed with the web).
