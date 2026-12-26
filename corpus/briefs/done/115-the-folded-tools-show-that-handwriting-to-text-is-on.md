# Brief 115: The folded note tools show that handwriting to text is on

**Drawing:** design/115-the-folded-tools-show-that-handwriting-to-text-is-on/, approved 2026-12-25. Of the two places
for the message the owner chose the gap above the page, and yes to the dot. Where a number here and the drawing
differ, the drawing wins.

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

## As drawn

- The folded row with the switch on: "More tools" in the accent colour with a small dot.
- A message of two lines in the gap above the page. The page stands where it stands without one.

## Decisions

All settled. None is open.

- **The sign is on the button that leads to the switch,** because the row has no room for a second button.
- **A message never moves the page.** Pushing the page down was drawn too: a line that was being written when the
  message came got a step of 16 px. So the message takes the 24 px above the page and the 8 px under the buttons.
- **The button's name says it too:** "More tools, handwriting to text is on".
- **Not every message goes by itself.** "The handwriting reader didn't load…" stays until the switch is pressed. It
  has the same place.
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

- The built page is captured beside the pictures in
  `design/115-the-folded-tools-show-that-handwriting-to-text-is-on/`, and the outcome names every difference.
- A two-line message that comes while a straight line is being drawn leaves the line straight, and the top edge of the
  page is at the same place before, during and after it.
- The spec passes, and the other specs in `apps/web/e2e/note-tools.spec.ts` pass unchanged.
- Captures at 390 and 360 px, light and dark, match the drawing. With a two-line message the page's first line of ink
  is in full view.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 115)". Web only, the owner deploys it.

- **As the Decisions say:** while "Handwriting to text" is on, the folded "More tools" is in the accent colour with an 8 px
  dot and is named "More tools, handwriting to text is on". A message takes the 8 px under the buttons and the 24 px above
  the page. From 768 px up nothing changes, and the switch is kept where it was.
- **The built page is the drawing.** 16 captures (switch on and off, folded and open, and a message, each at 390 and 360 px,
  light and dark) are the same as the ones the drawing was made from, pixel for pixel. No difference to name.
- **A message that comes while a line is drawn:** the top edge of the page is at 204 px before, during and after it at
  390 px, and at 252 at 360 px. The line's points have one height. The message is 32 px high and ends where the page
  begins, so the page's first line is in full view.
- **Three new cases** in `apps/web/e2e/note-tools.spec.ts`. The message in them is the reader's failure, which stays until
  the switch is pressed. The ten cases that were there pass unchanged. On the old code all three failed: the name was "More
  tools", and the message ended 11 px inside the page. Then each rule was broken once in a scratch copy:

| Test | Break | Message |
|---|---|---|
| folded, the button says that handwriting to text is on | the name doesn't say it | expected "More tools, handwriting to text is on", received "More tools" |
| the same | the colour stays | not expected, and received: the idle button's colour |
| a message of two lines ... at 390 and at 360 px | the message pushes the page down | 390 px: expected 204, received 228 |
| the same two | it starts at the row's edge | 390 px: expected <= 204, received 211 |

- **No test holds the dot,** only the captures do.
- **Left as it is:** two messages at once, or one of three lines on a phone narrower than 360 px, still reach over the
  page's top. That was so before, and the drawing doesn't show it.
- **Checks:** `note-tools.spec.ts` (13), `writing-assist.spec.ts` and `field-size.spec.ts` pass with one worker,
  `check:fast` and `check:conventions` exit 0. The full `npm run check` runs once for the briefs 114 to 118, and its result
  is in brief 118's outcome. Not run: the other browser specs, a real phone.
