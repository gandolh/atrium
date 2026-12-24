# Brief 70: A dot is kept and a text box shows every line

**Depends on:** none.

**Builder:** Sonnet: one condition and one height.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

In a note, a tap with the pen draws nothing, and a text box shows only its first line.

- **The dot.** `apps/web/src/note-kit/NoteSheet.tsx`, `endStroke`, drops a stroke with fewer than two points. A quick
  tap has one. The dot of an i, a full stop and an umlaut disappear unless the pen slides. Two taps in a touch browser
  on 2026-12-22 left no stroke. The drawing code already makes a dot of the right width from one point.
- **The text box.** `TextBoxView.tsx` draws a text field one line high that never grows. A box with three lines showed
  one, 20 px of 78. The PDF and the PNG print all of them, so the page and its export differ.

## Decisions

All settled. None is open.

- **A stroke of one point is kept,** for the pen and the highlighter.
- **The first finger of a pinch leaves no dot.** A stroke that a gesture took over is dropped, as today.
- **The text box is as high as its text,** measured from the field's own scroll height after each change of text,
  width or font. It has no scrollbar.

## Files you OWN

- `apps/web/src/note-kit/NoteSheet.tsx`, `TextBoxView.tsx`, and a test

## Files you must NOT touch

- The handwriting reader, `apps/web/src/note-kit/render.ts`

## What to do

1. Keep the one-point stroke, then try a tap, a pinch and a two-finger pan on a touch screen of 390 px.
2. Make the box grow.

## Acceptance

- A tap adds one stroke, shown on the page, in the PNG and in the PDF. Undo removes it.
- A pinch and a pan add none.
- A box with three written lines shows three at 390 px and at 1280 px, and still does after a reload.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 70)". Needs the web deploy, the owner's.

- **A stroke is dropped only when it has no point.** A pinch or a pan still takes the first finger's stroke away.
- **A text box is measured from its scroll height** after each change of its text, width, font size or the sheet's
  width, and when a font finishes loading.
- **Tests** are browser specs, `apps/web/e2e/note-marks.spec.ts`, outside the gate: run with one worker against a
  scratch server. All six failed on the code before. With the pinch no longer dropping the first finger's stroke, the
  pinch and the pan tests failed.
- **Looked at** at 390 and 1280 px with invented notes: taps with both tools, a two-finger tap (no mark), a three-line
  box before and after a reload, the PNG and the PDF.
- Not checked: a real phone or stylus. The touches were Chromium's.
- Seen, not changed: at 390 px the "Reset zoom" button lies under the bottom bar and can't be tapped.
