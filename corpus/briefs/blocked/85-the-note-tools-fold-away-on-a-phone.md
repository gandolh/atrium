# Brief 85: The note tools fold away on a phone

**Blocked by:** the owner's yes to the drawing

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

Two pictures at 390 x 844 px, light and dark, with a real note: the tools folded and unfolded. Beside them, today's
screen. They show:

- what stays in the one folded row. It has 358 px between its margins. Four tools of 44 px, two page buttons, "1/3" and
  a button that unfolds don't fit beside each other, so the drawing decides which go in. The pick to start from: the four
  tools, one button that shows the colour and the thickness in use, and the button that unfolds;
- where the rest stands when it is unfolded, and that it lies over the page and doesn't push it down;
- the button's sign and its name for a screen reader: "More tools" and "Fewer tools".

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
