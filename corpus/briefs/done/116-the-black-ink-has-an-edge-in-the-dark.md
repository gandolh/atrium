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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 116)". Web only, the owner deploys it.

- **As the Decisions say:** one class in `NoteToolbar.tsx`, the five inks have a 1 px edge in the app's `outline` colour, in
  the phone's panel and in the wide toolbar. The inks are 24 px as before, and 44 and 24 px to press. The swatch of your
  own colour wasn't touched.
- **The built page is the drawing.** Eight captures (the five inks, and with a colour of your own, at 390 and 1280 px,
  dark and light) are the same as the ones the drawing was made from, pixel for pixel. No difference to name.
- **The contrast, read from the pixels of the captures,** the black ink not in use:

| Capture | Edge to ink before | Edge to panel before | Edge to ink now | Edge to panel now |
|---|---|---|---|---|
| dark, 390 and 1280 px | 1.08 | 1.02 | 3.79 | 4.02 |
| light, 390 px | 11.97 | 1.26 | 4.44 | 3.40 |
| light, 1280 px | 12.15 | 1.25 | 4.44 | 3.43 |

- **Sepia,** which the drawing leaves out, was looked at in captures at 390 and 1280 px, with the inks and with what brief
  115 built: the edge is brown there, and every ink stands out.
- **No test holds the edge:** the brief leaves the spec as it is, so only the captures do.
- **Checks:** `note-tools.spec.ts` (13) passes unchanged with one worker, `check:fast` and `check:conventions` exit 0. The
  full `npm run check` runs once for the briefs 114 to 118, and its result is in brief 118's outcome. Not run: the other
  browser specs, a real phone.
