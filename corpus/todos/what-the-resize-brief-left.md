---
title: What the resize brief left
created: 2026-12-24
status: open
---

Left by brief 82 (a key in a book's text turns one page, and an EPUB keeps its line when the window changes its
size). The numbers are on [the reader-place page](../wiki/reader-place.md).

1. **Scroll view saves a place that can be a paragraph early.** `use-progress-sync.ts` saves the place epub.js
   reports. When the top edge cuts a paragraph's last line, epub.js names the paragraph's start: 304 px before the
   line being read in the fixture. Brief 82 gave the resize hook its own top line (`topLineCfi` in
   `apps/web/src/reader/epub/use-epub-theme.ts`); the saved place doesn't use it yet.
2. **A book opened in scroll view at a saved place lands early,** and so does the toolbar's switch from paged to
   scroll. Both show the place once, while the new view's layout still grows: page 5 of the fixture (character 3856)
   opened at character 2464. The resize hook shows its anchor a second time when the layout holds, and lands exactly.
3. **A page turned in the moment after a resize is undone** when the hook shows its anchor 180 ms later. Reasoned
   from the code, not measured.
4. **`fastWalks` in `apps/web/e2e/reader-state.spec.ts` checks its own speed** (150 ms for 100) and failed once on a
   busy machine. A spec that measures the machine fails for the machine.

All four are in [brief 92](../briefs/todo/92-a-book-in-scroll-view-opens-on-the-line-it-was-left-at.md).
