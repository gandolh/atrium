# Brief 116: The black ink can be seen in the dark theme

**Blocked by:** the owner's yes to its drawing on the design board

**Depends on:** 115 (same page and spec).

**Builder:** Sonnet: one style.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

In the dark theme the black ink nearly disappears among the colours of the note tools, unless it is the one in use.
Its thin edge is black too.

The swatches have the edge `ring-1 ring-black/10` (`apps/web/src/note-kit/NoteToolbar.tsx:126`), in the folded panel
and in the wide toolbar alike. The button that shows the ink in use got a disc in the paper's colour for the same
reason (`apps/web/src/note-kit/ToolFold.tsx:94`). Seen by the builder of brief 85.

## To draw first

- The five inks and the colour of your own in the dark theme, in the phone's panel and in the wide toolbar. Proposal:
  each colour lies on a disc in the paper's colour, as on the ink button.
- The same in the light theme, to see that nothing gets worse there.

## Decisions

All settled. None is open.

- **One style for both toolbars,** because they draw the same swatch.
- **The sizes to press stay:** 44 px on a phone, 24 px on a wide screen.
- **The inks themselves don't change,** nor what is on the page.

## Files you OWN

- `apps/web/src/note-kit/NoteToolbar.tsx`, and `apps/web/src/note-kit/ColorPicker.tsx` for the swatch of your own
  colour

## Files you must NOT touch

- The ink colours in `apps/web/src/styles/`

## What to do

1. Build it as drawn, and compare both widths and both themes.

## Acceptance

- Captures at 390 px and 1280 px, light and dark, match the drawing.
- In the dark captures the edge of the black ink has a contrast of at least 3 to 1 against what lies around it,
  measured in the capture.
- `apps/web/e2e/note-tools.spec.ts` passes unchanged.
- `npm run check` exits 0.
