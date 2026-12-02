# Brief 21: The note-writing code lives in its own folder, behind one entry file

**Depends on:** nothing. Run it before briefs 22, 23, 24 and the writing assist that brief 25 files, so their features
land in the folder once instead of moving later.

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner said: "We might want to extract this note writting functionality in an different folder
because it looks like we can re-use it to create a new app on imbatranimOS or other apps. Anyway, just separate it for
now and we might extract it in a library sometime."

Today [NoteEditor.tsx](../../../apps/web/src/notes/NoteEditor.tsx) is one 1,280-line file that mixes two jobs:

- **Writing on pages**: stroke rendering (`strokeLayers`, `outlineToPath`), the page background, `NoteSheet` (drawing,
  erasing, placing text, pinch zoom), the text box, the nib picker (`NibSlot`, `NibSwatch`, `NibIcon`), the `Toolbar`
  (tools, inks, thickness, page background, page navigation, adding a page), undo and redo, and page rendering to SVG
  and PNG (`pageToSvg`, `downloadPagePng`).
- **Being Atrium's note**: loading and saving (`useNote`, `useNoteAutosave` in
  [use-notes.ts](../../../apps/web/src/notes/use-notes.ts)), the title, the unsaved-copy stash and its recovered banner,
  the PDF export through the API, the session and profile, the back link.

The writing half reaches into the app: `lib/motion` (`EASE_PAPER_CSS`, `usePrefersReducedMotion`), `lib/tokens`
(`cssToken`) and the Base UI wrappers in `components/ui/` (`Menu`, `RadioGroup`). The notes contract and the nib
geometry live in `@ebook-reader/shared` ([notes.ts](../../../packages/shared/src/notes.ts)), which the API's PDF
renderer also uses.

## Decisions

All settled. None of them is open.

- **One folder, `apps/web/src/note-kit/`, with one public entry, `note-kit/index.ts`.** Not a package: no
  `package.json`, no workspace, no build of its own. Extraction into a library is a later, separate decision.
- **What goes in the kit**: everything in the writing half above, including the tool state, the page list and the
  current page, undo and redo, and page rendering to SVG and PNG.
- **What stays in `notes/NoteEditor.tsx`** (the host): loading and saving, the title, the stash and the recovered banner,
  the PDF export through the API, the save status, the header with the back link, the session and the router.
- **The interface is props and a hook's return value only.** Suggested shape (the builder may refine it): a
  `useNoteKit({ pages, onPagesChange })` hook that owns the tool state and the history and returns the actions the host
  needs (undo, redo, can-undo flags, replacing the pages as one undoable step for the recovered copy), plus
  `NoteToolbar` and `NoteSheet` components that take the hook's value, plus `renderPageSvg` and `downloadPagePng`. The
  host keeps owning `pages`, so autosave and the stash work as today.
- **No imports from the rest of Atrium.** Files in the kit import only React, npm packages (`perfect-freehand`,
  `@use-gesture/react`, `@base-ui/react`) and `@ebook-reader/shared` (the notes contract an extraction would take
  along). The small helpers it uses (`cssToken`, `usePrefersReducedMotion`, the paper easing) are copied into
  `note-kit/lib/`. The Base UI wrappers it needs are copied into `note-kit/components/ui/`, which the house check
  `check-base-ui` already accepts (its default wrapper glob is `**/components/ui`).
- **The boundary is checked, not hoped for.** Two rules in [.dependency-cruiser.cjs](../../../.dependency-cruiser.cjs):
  nothing under `apps/web/src/note-kit/` imports from `apps/web/src/` outside it, and nothing outside it imports a kit
  file other than `note-kit/index.ts`. `npm run check` runs dependency-cruiser.
- **Theming stays Atrium's for now.** The kit keeps the app's Tailwind token classes and the `--note-*` CSS variables.
  The new wiki page lists every token and variable the kit expects, which is the contract a future extraction must
  provide.
- **No behaviour or look changes.** Briefs 22 to 24 change the editor; this one only moves code.
- **Naming**: "note kit" goes into `wiki/glossary-authoring.md` as the folder's name (avoid: ink library, canvas
  module).

## Files you OWN

- `apps/web/src/notes/NoteEditor.tsx`, the new `apps/web/src/note-kit/` folder
- `.dependency-cruiser.cjs` (the two rules), `knip.config.js` if the entry file needs listing
- `corpus/`: the outcome, `log.md`, a new `wiki/note-kit.md` (what is in the kit, the interface, the theming contract,
  the boundary rules), the glossary entry

## Files you must NOT touch

- `notes/use-notes.ts`, `notes/notes-api.ts`, `lib/unsaved-stash.ts`, the notes list, `@ebook-reader/shared`, the API.

## Steps

1. Before shots of a note with each nib, the highlighter, a text box and a ruled page, at 1280x800 light and 390x844
   dark, into `corpus/verify/<date>-note-kit/`.
2. Move the writing half into the kit, copying the helpers and wrappers it needs; the host composes the hook and the
   two components.
3. The dependency-cruiser rules; prove each one fails on a deliberate bad import, then remove the import.
4. Walk the editor in the dev app: draw with every nib, highlight, erase, add, move and delete a text box, undo and
   redo, add and flip pages, change the page background, export a PNG and a PDF, reload and see the strokes saved,
   restore a recovered copy (write a stash by going offline in the dev tools, then reload).
5. After shots, the same note and sizes.

## Acceptance

- [ ] `apps/web/src/note-kit/index.ts` is the only kit file imported from outside the kit; no kit file imports from
      `apps/web/src/` outside the kit; both are dependency-cruiser rules that `npm run check` runs.
- [ ] The after shots match the before shots; every action in step 4 works as before.
- [ ] `wiki/note-kit.md` lists the interface and the theming contract and passes the lint.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- None of its own: nothing visible changes. It ships with the next `node cli.ts atrium deploy`.

## Owner decisions

- Asked 2026-12-02 (owner): separate the note-writing code into its own folder for a possible library later. The folder
  name, the host and kit split, the hook-plus-components interface and the dependency-cruiser rules are the
  controller's calls.

## Outcome

Built 2026-12-02. The writing half lives in `apps/web/src/note-kit/`: `index.ts` (the one public file),
`use-note-kit.ts`, `NoteToolbar.tsx`, `NibPicker.tsx`, `NoteSheet.tsx`, `TextBoxView.tsx`, `PageBackground.tsx`,
`page-geometry.ts`, `render.ts`, `tools.ts`, `lib/` (copies of `cssToken`, `usePrefersReducedMotion` with
`EASE_PAPER_CSS`, and `cn`) and `components/ui/` (the `Menu` and `RadioGroup` parts it uses). The interface:
`useNoteKit({ pages, onPagesChange })` returns a `NoteKit` (current page and index, tool, nib, colour, thickness step,
page actions, `beginChange`, `mutatePage`, `replacePages`, undo and redo with their flags); `NoteToolbar` and
`NoteSheet` take `{ kit }`; plus `renderPageSvg`, `downloadPagePng` and `BLANK_PAGE`. `NoteEditor.tsx` went from 1,280 to
366 lines. The exact types, the theming contract and the boundary are on `wiki/note-kit.md`; the glossary has "Note
kit".

Boundary: `note-kit-imports-nothing-of-the-app` and `note-kit-through-its-index` in `.dependency-cruiser.cjs`. Each made
`npm run check:conventions` exit 1 on a deliberate bad import (`import "../lib/cn"` in the kit,
`import "../note-kit/NoteSheet"` in the host) and 0 after it was removed. knip lists `src/note-kit/index.ts` as an
entry.

Checks: `npm run check` exit 0; `bash corpus/lint.sh` exit 0. Shots in `verify/2026-12-02-note-kit/` (a note with the
three nibs, the highlighter, a text box and a ruled page; 1280x800 light, 390x844 dark, full page and nib menu open):
before and after are byte-identical, and so are the sheet's and toolbar's DOM. The step-4 walk ran as a script in
headless Chromium with a mouse at 1280 light, before and after: every nib, blue and thickest ink, the highlighter, the
eraser, adding, typing, moving and deleting text boxes, two undos and a redo, the ruled background, adding a page, a
stroke and the grid background on it, flipping pages, PNG and PDF export, a reload, and a recovered copy (the PATCH
aborted across a reload, the banner, Restore, undo and redo of the restore). The saved page JSON after the reload and
after the restore, and the exported PNG, are byte-identical before and after; the two PDFs differ only by the note's
title, two pages each. Not exercised: sepia and a real touch pinch.

Deviations:

- `scripts/conventions.json`: the base-ui rule-5 inline-style record moved from `notes/NoteEditor.tsx` to the kit
  folder, where the inline styles now are. The file is outside the brief's list.
- `note-kit/lib/cn.ts` copies `cn()`, so the kit also imports `clsx` and `tailwind-merge`: the copied `Menu` wrapper
  merges classes with it (base-ui skill rule 4).
- `note-kit/use-note-kit.ts`: whether undo and redo are available is now state (`history`) set beside each stack change,
  instead of a tick plus reading the refs during render. Same behaviour, two fewer `react-hooks/refs` warnings.
- `TextBoxView` and `PageBackground` got their own files, so `NoteSheet.tsx` (287 lines) has room for briefs 22 to 24
  under the 400-line structure warning.
- `wiki/status.md`'s Notes line points to the new page.
- knip now warns that `EASE_PAPER_CSS` in `lib/motion.ts` is unused (a warning, like the file's other unused exports);
  the kit keeps its own copy.
- `wiki/ai-tells.md` still cites `NoteEditor.tsx` line numbers for code that moved; briefs 22 to 24 find those rows by
  their strings.
