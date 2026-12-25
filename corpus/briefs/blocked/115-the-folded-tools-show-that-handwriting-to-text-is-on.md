# Brief 115: The folded note tools show that handwriting to text is on

**Blocked by:** the owner's yes to its drawing on the design board

**Depends on:** none.

**Builder:** Sonnet: one mark and one style.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

On a phone the note tools fold into one row. "Handwriting to text" is inside the fold and stays on after a reload, so
a note can be turning writing into text with nothing on the screen that says so. A message under the folded row also
lies over the top of the page for its 4 seconds.

The switch is in the panel (`apps/web/src/note-kit/ToolFold.tsx:139-148`), and the row has only the button "More
tools" (`:98-113`). A message is a strip under the row, over the page (`:116-122`). Two lines of it cover about 18 px
of the page's top. Seen by the builder of brief 85.

## To draw first

- The folded row with the switch on. Proposal: the button "More tools" takes the accent colour and a small dot, and
  its name becomes "More tools, handwriting to text is on". Light and dark, at 390 and 360 px.
- The folded row with a two-line message. Proposal: the page moves down by the strip while it is there, so nothing is
  covered.

## Decisions

All settled. None is open.

- **The sign is on the button that leads to the switch,** because the row has no room for a second button.
- **From 768 px up nothing changes.**
- **Stored data stays as it is:** the switch is kept where it is kept today.

## Files you OWN

- `apps/web/src/note-kit/ToolFold.tsx`, `apps/web/e2e/note-tools.spec.ts`
- `corpus/wiki/note-kit.md`, "The toolbar below 768 px"

## Files you must NOT touch

- `apps/web/src/note-kit/writing-assist/`

## What to do

1. Write the spec: switch on, fold, and the button's name says so. Reload, and it still does.
2. Build both as drawn.
3. Bring the wiki page up to date.

## Acceptance

- The spec passes, and the other specs in `apps/web/e2e/note-tools.spec.ts` pass unchanged.
- Captures at 390 and 360 px, light and dark, match the drawing. With a two-line message the page's first line of ink
  is in full view.
- `npm run check` exits 0.
