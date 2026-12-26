---
summary: The note kit (apps/web/src/note-kit/, 2026-12-02) — the note editor's writing half behind one entry file; what is in it and what stays in NoteEditor, the useNoteKit / NoteToolbar / NoteSheet interface with exact types, the "Handwriting to text" fields (the reader itself is on note-kit-writing-assist.md), the toolbar's fold below 768 px (2026-12-24), the Tailwind tokens and CSS variables a host must provide, and the two dependency-cruiser rules that keep it extractable into a library.
updated: 2026-12-26
---

# The note kit

The note editor's **writing half** lives in [`apps/web/src/note-kit/`](../../apps/web/src/note-kit/index.ts), used only
through `note-kit/index.ts`. The owner asked on 2026-12-02 to separate it, since another app (imbatranimOS, or another
estate app) may reuse it, and to extract it into a library some day. It is a folder, not a package: no `package.json`,
no workspace, no build of its own. Extraction is a later, separate decision.

## What is in the kit, and what stays in the host

| In the kit | Stays in `notes/NoteEditor.tsx` (the host) |
|---|---|
| Stroke rendering (`strokeLayers`, `outlineToPath`), the page background | Loading and saving (`useNote`, `useNoteAutosave`) |
| `NoteSheet`: drawing, erasing, placing text, pinch zoom, the reset-zoom chip | The title field |
| The text box (`TextBoxView`): typing, moving, deleting | The unsaved-copy stash and its recovered banner |
| The nib picker (`NibSlot`: a split control, the pen button plus a chevron that opens the menu; `NibSwatch`, `NibIcon`) | The PDF export through the API |
| `NoteToolbar`: tools, inks, thickness, page background, page orientation, page navigation, adding a page (a plus icon); below 768 px its fold (`ToolFold`) | The Save button (`notes/SaveButton.tsx`), its Ctrl+S, the save status and the too-large alert |
| Tool state, the page list's current page, undo and redo | The header: back link, undo and redo buttons, the export group |
| Page rendering to SVG and PNG (`renderPageSvg`, `downloadPagePng`) | The session, the profile and the router |

The host owns `pages` (its `useState`), so autosave and the stash see every change as before. The scroll area around
the sheet (`bg-paper-low`, centred, `overflow-auto`) is the host's layout, not the kit's.

## Files

`index.ts` (the only public file) · `use-note-kit.ts` (the hook) · `NoteToolbar.tsx` · `ToolFold.tsx` (the toolbar below 768 px) · `NibPicker.tsx` · `NewPageBanner.tsx` · `icons.tsx` (SVG icons, 24 px box, 1.75 stroke; the fold's three dots are filled) · `ColorPicker.tsx` + `color.ts` (the custom colour swatch, wheel, hex helpers) ·
`NoteSheet.tsx` · `TextBoxView.tsx` · `PageBackground.tsx` · `page-geometry.ts` (stroke outlines, rule lines,
`fitsLandscape`; its test `page-geometry.test.ts`) · `render.ts` (SVG and PNG, `textBoxLines`) · `tools.ts` (the tool type, the five inks, the three thickness steps, `BLANK_PAGE`) ·
`lib/` (copies of `cssToken`, `usePrefersReducedMotion` with `EASE_PAPER_CSS`, and `cn`) · `components/ui/` (copies of
the `Menu`, `Popover`, `RadioGroup`, `Slider` and `Toggle` wrappers, only the parts the kit uses) · `writing-assist/`
(the handwriting reader, below). `check-base-ui` accepts `components/ui/` there by
its default `**/components/ui` glob.

## The interface

```ts
export { useNoteKit, type NoteKit, type NoteKitOptions } from "./use-note-kit";
export { NoteToolbar, type NoteToolbarProps } from "./NoteToolbar";
export { NewPageBanner, type NewPageBannerProps } from "./NewPageBanner";
export { NoteSheet, type NoteSheetProps } from "./NoteSheet";
export { renderPageSvg, downloadPagePng } from "./render";
export { BLANK_PAGE, type NoteKitTool } from "./tools";
```

```ts
type NoteKitTool = NoteTool | "eraser" | "text"; // NoteTool from @ebook-reader/shared

interface NoteKitOptions {
  pages: NotePage[];
  onPagesChange: Dispatch<SetStateAction<NotePage[]>>; // pass the host's setPages
  writingAssist?: boolean; // the "Handwriting to text" switch, when the host keeps it
  onWritingAssistChange?: (on: boolean) => void;
}

interface NoteKit {
  page: NotePage; // pages[pageIndex], or BLANK_PAGE
  pageIndex: number;
  pageCount: number;
  tool: NoteKitTool;
  setTool: (tool: NoteKitTool) => void;
  nib: NoteNib;
  setNib: (nib: NoteNib) => void;
  color: string; // starts as --note-ink-default, resolved when the hook first runs
  setColor: (color: string) => void;
  thicknessIndex: number; // 0..2 into the kit's thickness steps; starts at 1
  setThicknessIndex: (index: number) => void;
  setPageTemplate: (template: PageTemplate) => void; // undoable, no-op when unchanged
  setPageOrientation: (orientation: PageOrientation) => void; // undoable, no-op when unchanged or refused
  canTurnLandscape: boolean; // false while the current page's writing would cross a landscape page's foot
  prevPage: () => void;
  nextPage: () => void;
  addPage: () => void; // undoable; inserts a page after the current one, same background and orientation, and shows it
  beginChange: () => void; // pushes an undo step (the sheet calls it)
  mutatePage: (fn: (page: NotePage) => NotePage) => void; // changes the current page
  replacePages: (pages: NotePage[]) => void; // one undoable step, e.g. a recovered copy
  loadPages: (pages: NotePage[]) => void; // a text from elsewhere: Undo and Redo start again from it
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  writingAssist: boolean; // the host's value, else the kit's own for the session (off at first)
  setWritingAssist: (on: boolean) => void; // also clears assistStatus and calls onWritingAssistChange
  assistStatus: string | null; // the reader's line, shown in the toolbar's own role="status" span
  setAssistStatus: Dispatch<SetStateAction<string | null>>; // the sheet's reader writes it
}

function useNoteKit(options: NoteKitOptions): NoteKit;
function NoteToolbar(props: { kit: NoteKit }): JSX.Element;
function NoteSheet(props: { kit: NoteKit }): JSX.Element;
function NewPageBanner(props: { kit: NoteKit }): JSX.Element; // full-width "New page" button; the host puts it under the sheet
function renderPageSvg(page: NotePage): string;
function downloadPagePng(page: NotePage, filename: string): Promise<void>;
const BLANK_PAGE: NotePage; // { strokes: [], texts: [], template: "blank", orientation: "portrait" }
```

How the host uses it:

```tsx
const [pages, setPages] = useState<NotePage[]>([]);
const kit = useNoteKit({ pages, onPagesChange: setPages }); // before any early return
// header: kit.undo, kit.redo, kit.canUndo, kit.canRedo; PNG: downloadPagePng(kit.page, name)
<NoteToolbar kit={kit} customColor={customColor} onCustomColorChange={remember} />
// a column wrapper as wide as the sheet (max-w-3xl), centred by the host:
<NoteSheet kit={kit} />
<NewPageBanner kit={kit} />
```

`NoteToolbarProps` is `{ kit, customColor?: string | null, onCustomColorChange?: (hex: string) => void }`. The sixth
swatch after the five inks opens a popover (`ColorPicker.tsx`, `color.ts`): a wheel drawn with CSS conic and radial
gradients (hue around, saturation from the centre, a focusable handle: arrows turn the hue and change the saturation,
Shift takes bigger steps), a brightness slider and a `#rrggbb` hex field that refuses anything else. Every move calls
`kit.setColor(hex)` and `onCustomColorChange(hex)`. The kit holds no storage key: `NoteEditor.tsx` keeps the last
colour in `localStorage` under `atrium.note-custom-colour`, every read and write in a `try`/`catch`, and passes it
back as `customColor`. Without the props the swatch keeps the colour for the session only. No colour library: a
native `<input type="color">` draws each OS's own picker (Android shows a palette), and the small libraries draw a square.

Since 2026-12-02 each page has its own page orientation. The sheet, its background, the SVG and the PNG read the
page's height from `pageAspect(page)` in the shared package: `PAGE_ASPECT` for portrait, `1 / PAGE_ASPECT` for
landscape. Positions stay normalised to the page's width, so turning a page changes only the field. The toolbar's
"Page orientation" group, a portrait and a landscape page icon, sits after the page background. Landscape is faded and
`aria-disabled` while `fitsLandscape(page, textBoxLines)` is false. That happens when a stroke point lies
below the landscape foot at `1 / PAGE_ASPECT` or less than one stroke width above it, or when a text box's measured
lines end below the foot. Empty text boxes don't count. Picking the refused option changes nothing and shows the reason
in a `role="status"` span beside the group, for 4 seconds or until the next toolbar change; the reason is also its title.
The logic is `orientation-refusal.ts`. Landscape to portrait is always allowed. The PNG stays 1400 px
wide, so a landscape page exports at 1400 × 990.

Zoomed in, the sheet's bottom margin grows by its scaled overhang, `y + (scale − 1) × height`, and tweens with the
reset. The host's New page banner sits below the scaled sheet at every zoom. The pan re-clamps whenever the page's
shape changes: a page flip, a switch or an undo.

Rules the hook keeps from before the move: `onPagesChange` takes an updater function, since the sheet sends several
changes per pointer event (coalesced erase points, a text box drag); the history holds 50 steps; undo clamps the page
index to the restored page count, redo doesn't; seeding the pages from the server is not an undo step.

## The toolbar below 768 px

Since 2026-12-24 the toolbar folds wherever Tailwind's `md:` is off (`ToolFold.tsx`; `useToolsFold()` reads `not all and
(min-width: 48rem)`). The row keeps the tool group, the ink button (a dot in the ink's colour, sized by the thickness,
on a `bg-note-sheet` disc) and "More tools", named "Fewer tools" while open. The panel lies over the page, so unfolding
moves nothing: "Color", "Thickness" beside "Pages", "Paper" (background and orientation) and "Handwriting to text" with
its words. While that switch is on, the folded button is in the accent colour with an 8 px dot, and its name is "More
tools, handwriting to text is on" (2026-12-26). It opens folded every time; nothing is stored. A pointer down outside
the toolbar folds it (a capture listener on `document`; the nib menu and the colour popup count as inside), choosing
something doesn't. Escape folds it and puts the focus on the button, once an open menu or popup has closed. Both
`role="status"` lines stay mounted in the panel's block in either state. Folded, a message takes the 8 px under the
buttons and the 24 px that the host leaves above the page (`py-6` in `NoteEditor`), 32 px for two lines, so it covers
nothing and the page never moves: a line that is being written stays whole. Two messages at once, or three lines, still
reach over the page's top. From 768 px up the markup is what it was. The browser spec is
`apps/web/e2e/note-tools.spec.ts`.

## Saving, which the host does

The kit only reports a change. How the host saves a note, keeps an unsaved copy and settles two texts is in
[note-saving.md](note-saving.md).

## Handwriting to text

`writing-assist/` reads written lines into text boxes behind a toolbar switch (2026-12-04). The kit's side of it is in
the interface above (`writingAssist`, `setWritingAssist`, `assistStatus`, `setAssistStatus` and the two options); how
it reads, loads, caches and what it costs is in [note-kit-writing-assist.md](note-kit-writing-assist.md).

## The theming contract

The kit keeps Atrium's look. A host (or a future library's consumer) provides:

- **CSS variables**: `--note-sheet`, `--note-sheet-rule`, `--note-sheet-ink`, the five inks `--note-ink-default`,
  `--note-ink-blue`, `--note-ink-red`, `--note-ink-green`, `--note-ink-amber`, and `--font-ui`. `--dock-height` and
  `--bar-offset` are optional (the reset-zoom chip sits 16 px over both, `0px` when unset). The SVG and PNG export read
  the sheet, rule, ink and font variables at export time, with fixed light fallbacks.
- **Tailwind colour tokens**: `accent`, `danger`, `ink`, `ink-variant`, `paper`, `paper-low`, `paper-raised`,
  `paper-container`, `line`, `line-soft`, `outline` (the inks' edge), `note-sheet`, `note-sheet-ink`.
- **Other tokens**: radii `rounded-card`, `rounded-chip` (plus `rounded-sm`, `rounded-full`); shadows `shadow-l1`,
  `shadow-float` (plus `shadow-sm`); z-index `z-chrome`, `z-popup`; the `font-ui` and `font-code` families and the `text-micro` size.
  `text-white` and `ring-black/10` are Tailwind's own.
- **Base UI** 1.9.0 (`@base-ui/react/menu`, `radio`, `radio-group`, `toggle`), `perfect-freehand`, `@use-gesture/react`,
  `clsx`, `tailwind-merge` and `onnxruntime-web` 1.31.1 (the handwriting reader). A host's bundler must emit the worker,
  the `.onnx` and the `.wasm` as assets. `note-kit/lib/cn.ts` copies the app's `cn()` with its token lists: a token
  added to the app's `cn()` that the kit uses goes into the kit's copy too.
- **`@ebook-reader/shared`**: the notes contract (`NotePage`, `Stroke`, `TextBox`, the nib passes, `PAGE_ASPECT`,
  `pageAspect`, `PAGE_ORIENTATIONS`, `STROKE_VB`), which the API's PDF export also uses (each page at A4 in its own
  direction, 595.28 × 841.89 pt or 841.89 × 595.28 pt). An extraction takes it along.

## The boundary

Two rules in [`.dependency-cruiser.cjs`](../../.dependency-cruiser.cjs), run by `npm run check` (`check:conventions`):

- **`note-kit-imports-nothing-of-the-app`**: no file under `apps/web/src/note-kit/` imports from `apps/web/src/`
  outside it. The kit imports React, npm packages, `@ebook-reader/shared` and its own files.
- **`note-kit-through-its-index`**: nothing outside the kit imports a kit file other than `note-kit/index.ts`.

Both failed on a deliberate bad import when they were added (2026-12-02). knip lists `src/note-kit/index.ts` as an
entry, so the public exports nobody calls yet (`renderPageSvg`, the types) are not reported. The inline-style record in
`scripts/conventions.json` (base-ui rule 5) names the kit folder: the sheet's geometry and the ink swatches' colour.
`.dependency-cruiser.cjs` also overrides the preset's `not-to-unresolvable` rule by name to let one import through:
`onnxruntime-web/ort-wasm-simd-threaded.wasm?url`, which Vite resolves through the package's exports map and the
cruiser's resolver can't (2026-12-04).

A feature that needs storage or the server (the custom colour's `localStorage`, Save) takes a prop or a callback from
the host.
