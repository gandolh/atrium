---
title: What the fold brief left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 115](../briefs/blocked/115-the-folded-tools-show-that-handwriting-to-text-is-on.md)
(waits for its drawing), [brief 116](../briefs/blocked/116-the-black-ink-has-an-edge-in-the-dark.md) (waits for its
drawing) and [brief 117](../briefs/blocked/117-the-note-header-has-two-rows-at-360-px.md) (waits for its drawing).

Left by brief 85 (on a phone the note tools fold into one row). The fold is described on
[the note-kit page](../wiki/note-kit.md). The first three change what a person sees, so each is drawn before it is
built.

1. **While the tools are folded nothing shows that "Handwriting to text" is on.** The switch is in the panel and
   survives a reload, so a note can be turning writing into text with no sign of it on the screen.
2. **The black swatch has no edge in the dark theme.** The swatches carry `ring-1 ring-black/10`
   (`apps/web/src/note-kit/NoteToolbar.tsx`), which is invisible on the dark panel, so the unchosen black one nearly
   disappears. The ink button got a disc in the sheet's colour for the same reason. The wide toolbar has it too.
3. **At 360 px the header has three rows,** with Save on a row of its own: 228 px before the page, against 180 px at
   390.
4. **A tap right after a fast stroke gives no click in the touch browser,** on "More tools" and on the eraser alike,
   within about a second of a stroke that ends at speed. No click event arrives, so it isn't the fold's code. Try it
   on a real phone before anything is built: a quick line, then "More tools" at once.
5. **Folded, a two-line message lies over about 18 px of the page's top** for its 4 seconds. Unfolded it stands under
   its group.
6. **The handwriting spec times its pause with the wall clock.** `apps/web/e2e/writing-assist.spec.ts` takes
   `Date.now()` when the pen lifts and again when the text box is there, and wants at least 1500 ms between them. On a
   machine whose clock steps back the difference is negative and the test fails (seen once on 2026-12-24, passed on
   the next run). `performance.now()` doesn't step.
