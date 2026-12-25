# Brief 116: The black ink can be seen in the dark theme

**Drawing:** design/116-the-black-ink-has-an-edge-in-the-dark/, approved 2026-12-25. Of the two ways the owner chose
the thin edge. Where a number here and the drawing differ, the drawing wins.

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

## As drawn

- The five inks and the colour of your own with the thin edge, in the phone's panel and in the wide toolbar, dark and
  light. Measured in the drawing, in the dark: 3.8 to 1 against the black ink and 4.0 to 1 against the panel.

## Decisions

All settled. None is open.

- **A thin edge in the app's `outline` colour, no disc of paper.** The disc made the coloured part smaller, 18 px and
  not 24, and filled the dark toolbar with white rings.
- **One style for both toolbars,** because they draw the same swatch.
- **The sizes to press stay:** 44 px on a phone, 24 px on a wide screen.
- **The inks themselves don't change,** nor what is on the page.

## Files you OWN

- `apps/web/src/note-kit/NoteToolbar.tsx`. The swatch of your own colour needs nothing: its ring shows a dark colour
  already.

## Files you must NOT touch

- The ink colours in `apps/web/src/styles/`

## What to do

1. Build it as drawn, and compare both widths and both themes.

## Acceptance

- The built page is captured beside the pictures in `design/116-the-black-ink-has-an-edge-in-the-dark/`, and the
  outcome names every difference.
- Captures at 390 px and 1280 px, light and dark, match the drawing.
- In the dark captures the edge of the black ink has a contrast of at least 3 to 1 against what lies around it,
  measured in the capture.
- `apps/web/e2e/note-tools.spec.ts` passes unchanged.
- `npm run check` exits 0.
