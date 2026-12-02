# Brief 24: A note page can be portrait or landscape, in the editor and in its exports

**Depends on:** 21 (the sheet and the toolbar live in the note kit), 22 (the New page banner copies the current page's
settings).

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Also add some options for landscape vs portrait orientation of the page."

Every page is portrait today, and the shape is one shared constant:

- `PAGE_ASPECT = 1.414` in [notes.ts](../../../packages/shared/src/notes.ts). Positions are normalised to the page's
  width (width 1, height `PAGE_ASPECT`). `notePageSchema` holds `strokes`, `texts` and `template` (with
  `.default("blank")`, so pages stored before templates still parse).
- The editor sizes the sheet and the page background from `PAGE_ASPECT`, and so do `pageToSvg` and the PNG export
  (all moved into the note kit by brief 21).
- The API's PDF export, [note-pdf.service.ts](../../../apps/api/src/features/notes/note-pdf.service.ts), draws every
  page at A4 portrait (`PAGE_WIDTH_PT` 595.28, height `PAGE_WIDTH_PT * PAGE_ASPECT`) and scales by `VB_TO_PT`.
- No test covers the PDF export or the page schema today.

## Decisions

All settled. None of them is open.

- **Orientation is per page**, as in GoodNotes and Notability, next to the page background it already has. A new field
  on `notePageSchema`: `orientation: z.enum(["portrait", "landscape"]).default("portrait")`, so every stored note parses
  unchanged.
- **One helper gives the shape**: `pageAspect(page)` in the shared package returns `PAGE_ASPECT` for portrait and
  `1 / PAGE_ASPECT` for landscape. Positions stay normalised to the page's width, so nothing stored is rewritten.
  Every place that read `PAGE_ASPECT` reads the helper: the sheet, the page background, the SVG and PNG exports, the
  PDF export.
- **The PDF** draws each page at its own size: A4 portrait (595.28 × 841.89 pt) or A4 landscape (841.89 × 595.28 pt),
  with the scale taken from that page's width. One note can mix both.
- **The control**: a two-option group "Page orientation" (a portrait and a landscape page icon, SVG like the others)
  beside the page background group, for the current page. It is undoable like a background change.
- **Changing a page that has ink or text**: landscape to portrait never loses anything (the page only grows taller).
  Portrait to landscape halves the height, so when any stroke point or text box lies below the landscape page's foot
  (`y > 1 / PAGE_ASPECT`), the landscape option is disabled, with the reason as its title: "Writing in the lower half
  would fall off a landscape page. Add a new page for landscape." Nothing is ever cut or scaled.
- **New pages** (the banner and "Add page" from brief 22) take the current page's orientation along with its
  background.
- **The accepted cost of a stale client**: an old bundle parses notes through `noteSchema.parse`, whose object drops
  unknown keys, so editing a landscape note there would save its pages back as portrait. It is the same trade the owner
  accepted for the nibs (the comment on `noteToolSchema` in `notes.ts`): one always-current SPA bundle keeps the window
  small. The API and the web deploy together.
- **Naming**: "page orientation" goes into `wiki/glossary-authoring.md` (avoid: layout, rotation).

## Files you OWN

- `packages/shared/src/notes.ts` (the field and `pageAspect`), a test for it under the shared package or the API's tests
- `apps/api/src/features/notes/note-pdf.service.ts`, a new API test such as `apps/api/test/note-pdf.test.ts`
- the sheet, the page background, the exports and the toolbar in `apps/web/src/note-kit/`
- `corpus/`: the outcome, `log.md`, `wiki/note-kit.md`, the glossary entry

## Files you must NOT touch

- The note routes' contract beyond the page schema, the notes list, the stroke geometry (`strokeNibPasses`).

## Steps

1. Tests first: a stored page without the field parses as portrait; a note with one portrait and one landscape page
   exports a PDF whose two pages have the right sizes (read the MediaBox with `pdf-lib`), and a stroke near the right
   edge of the landscape page lands inside it.
2. The schema field, `pageAspect`, and the PDF export.
3. The editor: the sheet, the background, the control with its disabled rule, new pages, the SVG and PNG exports.
4. In the dev app: a landscape page with ink, a switch back to portrait, the disabled case on a full portrait page,
   undo of a switch, a PDF and a PNG of a mixed note. Shots at 1280x800 light and 390x844 dark of a landscape page into
   `corpus/verify/<date>-page-orientation/`.

## Acceptance

- [ ] The new tests pass; stored notes open unchanged.
- [ ] A landscape page draws, saves, reloads and exports (PDF and PNG) as landscape; a mixed note exports both sizes.
- [ ] Portrait to landscape is refused, with its reason, when writing sits in the lower half; nothing is ever cut off.
- [ ] Pinch zoom and drawing still land where the pointer is on a landscape page at 390x844.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout (the API and the web together).

## Owner decisions

- Asked 2026-12-02 (owner): options for landscape and portrait pages. Per-page orientation, the refusal instead of
  cutting or scaling, A4 in both directions and new pages copying the orientation are the controller's calls.
