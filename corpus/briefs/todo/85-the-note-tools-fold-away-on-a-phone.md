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
