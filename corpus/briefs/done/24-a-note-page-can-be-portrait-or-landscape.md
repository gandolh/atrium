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

## Outcome (2026-12-02)

Built as specified, with the deviations below. `notePageSchema` has `orientation` after `template`, portrait by
default. `pageAspect(page)` and `PAGE_ORIENTATIONS` come from the shared package, and a page without the field reads as
portrait. The PDF export draws portrait pages at 595.28 × 841.89 pt and landscape pages at 841.89 × 595.28 pt, scaled
by each page's own width. In the note kit, `useNoteKit` gained `setPageOrientation` (undoable, a no-op when unchanged
or refused) and `canTurnLandscape`. `addPage` copies the orientation along with the background. The toolbar's "Page
orientation" group sits after the page background, with two new SVG page icons. The sheet, `PageBackground`,
`ruleLines`, the SVG and the PNG take the page's height from `pageAspect`. The PNG stays 1400 px wide, so a landscape
page exports at 1400 × 990.

Folded in from brief 22: zoomed in, the sheet's bottom margin grows by its scaled overhang, so the New page banner sits
below the scaled sheet at every zoom. The margin tweens with the reset. The pan re-clamps when the page's shape
changes, so a page zoomed at a portrait page's foot doesn't float above its box after a flip to a landscape page.

Tests: `apps/api/test/note-pdf.test.ts` covers an old page parsing as portrait, a mixed note's MediaBoxes read with
`pdf-lib`, and ink near a landscape page's right edge. That last test rasterises the page and finds the ink at
`0.97 × 841.89` pt, past a portrait page's width. Through the routes, a note stored without the field opens and
exports as portrait, and its stored JSON is byte-identical after both reads. A landscape page saves and reloads.
`apps/web/src/note-kit/page-geometry.test.ts` covers the fit rule and the rule lines. `route-schemas.test.ts` now
expects `orientation: "portrait"` on the pages it reads back.

Walk (Chromium, scratch account). At 1280 light, landscape was enabled with ink in the top half, and the page drew at
0.706. A stroke to x 0.985 saved, and a reload kept the page landscape. Back to portrait, undo, redo and undo gave
1.41, 0.706, 1.41 and 0.706. The New page banner made a landscape page 2. On a portrait page with ink at y 1.1, the
landscape option was `aria-disabled` with the reason as its title, and neither a click nor ArrowRight changed the page.
The mixed note's PDF had pages of 841.89 × 595.28 and 595.28 × 841.89 pt, and its PNGs were 1400 × 990 and
1400 × 1980. The banner sat 12 px below the sheet's visual foot at 1x, 126 % and 400 %, panned to the top and to the
foot, and after the reset, in both orientations. At 390 × 844 dark with touch, a two-finger pinch reached 400 %, and
the first and last points of a one-finger stroke saved exactly at `(client − rect.left) / rect.width`. Shots in
`verify/2026-12-02-page-orientation/`: landscape at 1280 light, 390 dark and 360 sepia, the refused option, and the
zoomed touch stroke. No sideways overflow at 390 or 360 px. Every target is 44 px or more at 390 and 360 px.

Deviations:

- The fit rule is stricter than the brief's literal `y > 1 / PAGE_ASPECT`, so that nothing is ever cut off. A stroke
  point refuses when it lies less than one stroke width above the foot, since the pencil's grain reaches about that
  far. A text box refuses when its measured lines end below the foot. A text box with no text doesn't count. See
  `apps/web/src/note-kit/page-geometry.ts:61`.
- Steps 1 and 2 share commit 564a368, so no commit on `main` has a failing test.
- `apps/api/src/features/notes/mapper.ts:5` (the API's `BLANK_PAGE`) and `apps/api/test/route-schemas.test.ts:77,88`
  are outside the brief's file list. Both follow from the new required field.
- The portrait PDF page grew from 841.73 pt (595.28 × 1.414) to the true A4 height of 841.89 pt. Content stays
  anchored to the top. A landscape page's content runs about 0.1 pt past its foot, which no ink reaches.

Left for later: the refusal's reason is a `title`, which a touch screen never shows. The board ticket asks the owner
whether to keep it.

Follow-up 2026-12-02: the refusal's reason is now visible on every device. The refused Landscape option is
`aria-disabled="true"` (faded, title kept for desktop hover) and no longer `disabled`, so it can be picked. Picking it leaves the orientation alone and shows the reason in a `role="status"` span beside the orientation
group, in the kit's own tokens and with no app import. The line clears after 4 seconds or when the tool, ink,
thickness, background, orientation or page changes. The pick logic lives in `apps/web/src/note-kit/orientation-refusal.ts`,
with its test beside it. The repo has no DOM test runner, so the test covers the pick rule and the toolbar's server-rendered
markup (`aria-disabled`, not `disabled`, and the status region); the tap, the timer and ArrowRight (which leaves the value alone and shows no line) were walked in
Chromium with touch at 390 × 844 in dark, light and sepia. Shot: `verify/2026-12-02-page-orientation/after-refusal-touch-390-dark.png`.

