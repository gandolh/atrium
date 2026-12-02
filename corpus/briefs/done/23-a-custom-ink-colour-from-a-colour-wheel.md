# Brief 23: After the preset inks, a colour wheel picks any ink colour

**Depends on:** 21 (the toolbar lives in the note kit), 22 (it reworks the same toolbar).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "After the preset colors, let the user pick it's color from a color wheel."

Today the toolbar's Color group (`INKS` in the editor, before brief 21 moved it into the note kit) is five round
swatches: Ink, Blue, Red, Green and Amber, each a CSS variable (`--note-ink-*`) resolved to its value when the editor
mounts. A stroke stores its colour as a string (`strokeSchema.color`, `z.string()`, in
[notes.ts](../../../packages/shared/src/notes.ts)). The API's PDF export reads it with `parseInkColor` in
[note-pdf.service.ts](../../../apps/api/src/features/notes/note-pdf.service.ts), which accepts `#rgb`, `#rrggbb` and
`rgb()`; anything else falls back to the sheet's ink. The PNG export writes it as an SVG fill.

## Decisions

All settled. None of them is open.

- **A sixth swatch after the five presets**, "Custom colour": a rainbow ring until a colour is chosen, then that colour
  with the ring as its edge. Pressing it opens a popover (the kit's own copy of the `Popover` wrapper) holding:
  - **a colour wheel**: hue around the circle, saturation from the centre out, drawn with CSS conic and radial
    gradients, with a round handle you drag with a pointer;
  - **a brightness slider** under it (the kit's copy of the `Slider` wrapper);
  - **a hex field** for an exact value, and the current colour as a preview swatch.
  The pen draws in the new colour as soon as the handle moves; Esc or a tap outside closes the popover.
- **The output is `#rrggbb`**, which the stroke schema stores, the PDF export reads and the PNG export draws. No schema
  or API change.
- **Remembered per browser**: the last custom colour comes back as the sixth swatch next time. The kit stays free of
  storage keys: it takes the colour and a change callback as props, and the host (`notes/NoteEditor.tsx`) keeps it in
  `localStorage`, every read and write in a `try`/`catch`.
- **No new dependency.** The wheel is drawn in the kit (about the size of the nib picker). Rejected: the native
  `<input type="color">` (each OS draws its own picker, and Android shows a palette, not a wheel) and a picker library
  (the small ones draw a square, not a wheel).
- **Keyboard**: the wheel's handle is focusable; Left and Right turn the hue, Up and Down change the saturation, with an
  `aria-valuetext` such as "Hue 210 degrees, saturation 80 percent". The slider and the hex field are ordinary controls.
- **Radius**: the wheel, its handle and the swatch are circular affordances, which the design gate allows `full` for.
- **How the raw colours pass the design gate**: the wheel's gradients and the picked colour are computed values set
  through inline `style`, as the preset swatches already set `background: var(--note-ink-*)`; no colour goes into a
  class name, so `check-base-ui`'s rule against arbitrary colours in class names holds. The popover's own surfaces use
  the theme's tokens.

## Files you OWN

- the toolbar's colour group and new colour-wheel files in `apps/web/src/note-kit/`, its `components/ui/` copies of
  `Popover` and `Slider`
- `apps/web/src/notes/NoteEditor.tsx` (keeping the custom colour)
- `corpus/`: the outcome, `log.md`, `wiki/note-kit.md` (the new props)

## Files you must NOT touch

- `@ebook-reader/shared`, the API, the preset inks' tokens.

## Steps

1. Before shots of the toolbar at 1280x800 light and 390x844 dark into `corpus/verify/<date>-ink-wheel/`.
2. The swatch, the popover, the wheel, the slider and the hex field.
3. Draw with three custom colours (one picked by keyboard, one typed as hex), export the PDF and a PNG, and check both
   show the same colours; reload and see the last custom colour kept.
4. After shots, plus the popover open at both sizes.

## Acceptance

- [ ] A colour picked on the wheel draws strokes in that colour, and the PDF and PNG exports show it.
- [ ] The wheel works with a pointer, a finger (390x844 touch emulation) and the keyboard; the hex field accepts
      `#rrggbb` and refuses anything else with a short message.
- [ ] The last custom colour is back after a reload.
- [ ] Light, sepia and dark checked; the popover fits a 360 px screen without scrolling the page sideways.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): a colour wheel after the preset colours. The popover's contents, the hex output, keeping
  the colour per browser and drawing the wheel without a library are the controller's calls.

## Outcome (2026-12-02)

Built as specified. `note-kit/ColorPicker.tsx` holds the swatch (rainbow ring until a colour is chosen), the popover,
the wheel (CSS conic + radial gradients, a pointer-draggable focusable handle, `aria-valuetext` such as "Hue 120
degrees, saturation 65 percent"), the brightness slider and the hex field; `color.ts` converts HSV and hex. The kit's
`Popover` and `Slider` copies are in `note-kit/components/ui/`. `NoteToolbar` takes `customColor` and
`onCustomColorChange`; `NoteEditor.tsx` keeps the colour in `localStorage` (`atrium.note-custom-colour`). The wheel is
hand-built: the native `<input type="color">` draws each OS's own picker and the small libraries draw a square.

Walk (Chromium, scratch account): a pointer click, six Right presses plus Up and Down, and a typed `#8a2be2` dimmed by
the slider gave `#a6ff4d`, `#59ff59` and `#6b21b0`; the saved note, the PNG and the PDF (rasterised) held exactly those
three colours. Short hex, a named colour and the like show "Use six hex digits, like #2f5486." and change nothing.
After a reload the swatch showed the last colour. A tap on the wheel at 390x844 with touch emulation moved the handle.
The popover fits 1280, 390 and 360 px without sideways scrolling, in light, sepia and dark. `npm run check` exits 0.

Folded in from brief 22: the five ink swatches have a 44 px hit area on a phone (a 24 px dot inside a 44 px button; no
target under 44 px tall is left at 390 and 360 px), and the nib menu's strokes sit on a sheet-coloured chip with an edge,
so the ink shows in dark. Shots in `verify/2026-12-02-ink-wheel/`.
