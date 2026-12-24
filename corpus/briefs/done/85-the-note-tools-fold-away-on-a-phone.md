# Brief 85: The note tools fold away on a phone

**Drawing:** design/85-the-note-tools-fold-away-on-a-phone/, approved 2026-12-23. Where a number here and the drawing
differ, the drawing wins.

**Depends on:** none. Brief 70 changes the sheet, not the tools.

**Builder:** Opus: one bar in two shapes, and a design choice.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the owner's answer of that day: the tools fold away on a phone. Line numbers are from that day.

## Context

On a phone of 390 x 844 px the note editor's header and tools take 390 px, almost half of the screen, and they stay
there while you write (`sticky` in `apps/web/src/notes/NoteEditor.tsx:396`).

`apps/web/src/note-kit/NoteToolbar.tsx:83` puts seven groups in one row that wraps: the tools, "Handwriting to text",
the colours, the thickness, the page background, the page orientation, and the pages. On a phone every button is 44 px,
so they wrap into several rows. Most of them are chosen once a note: a background, an orientation, handwriting.

## The drawing

Drawn and approved on 2026-12-23: the note editor at 390 x 844 px with an invented note, folded and unfolded, light and
dark, and the screen as it was beside them. What the owner approved with it:

- **The folded row:** the pen with its nibs, the highlighter, the eraser and text in their group, then a button that
  shows the colour and the thickness in use, and at the right end the button that unfolds. The page buttons and "1/3"
  are behind the fold, so turning a page takes two taps. "New page" stays under the page.
- **The ink button** shows a dot in the ink's colour, sized by the thickness, on a disc in the sheet's colour
  (`bg-note-sheet`), so black ink shows in the dark theme too. A tap on it unfolds as well.
- **The button that unfolds** carries three dots. Its name is "More tools", and "Fewer tools" while it is open. Open, it
  looks pressed like the toolbar's other pressed buttons.
- **The panel** stands under the row, over the page and as wide as the screen. From the top: "Color" with the swatches;
  "Thickness", and beside it "Pages" with the page buttons and "Add page"; "Paper" with the background and the
  orientation; then "Handwriting to text" as a button with its sign and its words. The four words over the groups are
  new: a phone has no hover that names a button.
- **Measured in the drawing:** the header and the tools take 180 px (366 before), the page starts 204 px down (390
  before), and the panel is 312 px high.

`NoteToolbar.sketch.txt` in the drawing's folder is the patch the pictures came from. It is a sketch, not the build:
folding at a stroke, Escape, the focus, the two messages and the keyboard order aren't in it.

## Decisions

Settled, whatever the drawing says.

- **Below 768 px only,** the width where the buttons become 44 px today (`md:`). From there up nothing changes.
- **The fold is the kit's own,** in `NoteToolbar.tsx`. The kit knows its groups, and another host gets it too.
- **It opens folded, every time.** Nothing is stored.
- **A stroke on the sheet folds it.** You unfold to choose something and then write. The toolbar listens for a pointer
  down outside itself, because `NoteSheet.tsx` belongs to brief 70.
- **Choosing something doesn't fold it.** A colour and a thickness are often chosen together.
- **The two messages stay visible while it is folded:** the one from the handwriting reader and the one on an orientation
  that is refused. They are `role="status"`, and a hidden one says nothing.
- **Everything is reached with the keyboard,** and Escape folds it and returns the focus to the button.

## Files you OWN

- `apps/web/src/note-kit/NoteToolbar.tsx`, `icons.tsx`, and a file beside them for the fold if it needs one
- `apps/web/src/notes/NoteEditor.tsx`: the header's layout only
- `apps/web/e2e/note-tools.spec.ts` (new)
- `corpus/wiki/note-kit.md`, `corpus/wiki/design-components.md`

## Files you must NOT touch

- `NoteSheet.tsx`, `TextBoxView.tsx`: brief 70 has them
- The saving in `NoteEditor.tsx`

## What to do

1. Build what the drawing shows.
2. Measure the height of the header and tools at 360, 390 and 767 px, folded and unfolded, before and after.
3. Write with a finger on a real phone, or in a touch browser of 390 px: change the colour twice and the page once.

## Acceptance

- At 390 x 844 px the header and the folded tools together take 200 px or less, and the page starts right under them.
- Unfolding doesn't move the page.
- At 768 px and up the screen is the same, picture against picture.
- Every tool that is there today can be reached at 360 px, by tap and by keyboard.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 85)". Web only.

- **The fold** is `apps/web/src/note-kit/ToolFold.tsx`; `NoteToolbar.tsx` builds its groups once and lays them out in the
  wide row or in the fold. `NoteEditor.tsx` is untouched: the header fits as it is. From 768 px up the markup is what it
  was: pictures at 768 x 1024 and 1280 x 800, light and dark, before the first edit and after the last, differ in 0
  pixels, four of four.
- **Heights of header and tools,** folded and unfolded alike, since the panel lies over the page:

  | Width | Before | After | The page starts at |
  | --- | --- | --- | --- |
  | 360 px | 414 px | 228 px | 252 px (438 before) |
  | 390 px | 366 px | 180 px | 204 px (390 before) |
  | 767 px | 248 px | 180 px | 204 px (272 before) |

  The panel is 312 px at each width, as drawn. At 360 px the header has three rows, today as before: the Save button
  doesn't fit beside Undo, Redo and the export. The brief's 200 px is for 390.
- **What the drawing left open, and what was chosen.** The two messages are in the panel's block in either state, so
  they are never made anew: unfolded, the refusal shows under "Paper" and the reader's line under its button; folded,
  a message is a strip under the row, over the top of the page, and nothing moves. The ink button is named "Color and
  thickness", the sketch's name: it is not among the seven approved words, and a button needs a name. A pointer down in
  the nib menu or the custom colour popup counts as inside, or picking a custom colour would fold the tools under it.
  Escape closes an open menu or popup first, then folds. The fold is a plain button with `aria-expanded`, as in the
  sketch, not a Base UI popup: the panel is a part of the toolbar, and the brief gives it its own listener.
- **Tests:** `apps/web/e2e/note-tools.spec.ts`, ten browser tests at 390 x 844 with touch, one of them through 768 and
  360 px, and one at 768 x 1024. The tools that must be reached at 360 px are read from the wide toolbar in the page,
  23 on 2026-12-24. On the old code nine failed and the tenth, which holds that 768 px has no fold, passed. Then
  twelve breaks, one at a time, each caught: the fold kept in the browser's storage; opening unfolded; a row 48 px
  taller; the panel pushing the page down; a tap inside folding; no listener for the page; Escape leaving the focus;
  Escape doing nothing; the messages hidden while folded; the orientation left out of the panel; the button skipped by
  Tab; the fold starting at 800 px.
- **Step 3 ran in a touch browser of 390 px, not on a phone.** A stroke, the colour twice, the thickness and the page
  once, in light, dark and sepia; pictures folded, unfolded and after the stroke were looked at beside the drawing's,
  and 360 px beside them.
- **Two older browser specs reach a tool that is now behind the fold, and were left as they are,** because this brief
  doesn't own them. `writing-assist.spec.ts` at 390 px presses "Handwriting to text" and `field-size.spec.ts` presses
  "Custom colour"; each waits for its button until its time is up. With "More tools" pressed first they pass, and the
  handwriting spec also needs "Fewer tools" after the switch, since the unfolded tools lie over the top of the page
  where it writes.
- **Seen and left:** in the touch browser, a tap within about a second of a stroke that ends at speed gives no click,
  on "More tools" and on the eraser alike, as if the browser took it for the end of a fling; a real phone may not do it.
  While the tools are folded nothing shows that "Handwriting to text" is on. "Reset zoom" is fixed to the foot of the
  screen, so this change doesn't move it.

**Checks run:** `npm run check` exit 0; the new spec, 10 passed; `note-marks`, `notes-state`, `notes.replay` and
`overflow`, 36 passed; all against a scratch copy with invented notes. **Checks skipped:** a real phone; the other
browser specs. **Owner steps:** write on a phone (a quick line, then at once "More tools"); the two older specs' extra
step; `node cli.ts atrium deploy` from vps-deploy.

**Added 2026-12-24, after the hand-back:** the two older specs took their extra step in the next commit, as the
drawing has both tools in the panel. With it `note-tools`, `field-size` and `writing-assist` pass on the committed
code. What is left is in [the todo](../../todos/what-the-fold-brief-left.md).
