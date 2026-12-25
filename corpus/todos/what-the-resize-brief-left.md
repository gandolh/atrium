---
title: What the resize brief left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 105](../briefs/todo/105-a-scroll-right-after-a-resize-is-kept.md).

Left by brief 82 (a key in a book's text turns one page, and an EPUB keeps its line when the window changes its
size). The numbers are on [the reader-place page](../wiki/reader-place.md). Items 1 to 4 are closed by
[brief 92](../briefs/done/92-a-book-in-scroll-view-opens-on-the-line-it-was-left-at.md) (2026-12-25), which left 5 and 6.

1. ~~Scroll view saves a place that can be a paragraph early.~~ The place saved is the top line.
2. ~~A book opened in scroll view at a saved place lands early,~~ and so does the toolbar's switch. Opening was exact:
   what it was given was early. The switch is shown twice now, at the place the reader is at.
3. ~~A page turned in the moment after a resize is undone.~~ It was. The turn now waits for the kept place.
4. ~~`fastWalks` checks its own speed.~~ It counts that more than one size arrived before the reader rested.
5. **A scroll by wheel or finger in the moment after a resize is still undone** when the kept place is shown again, in
   less than half a second. The browser makes that scroll itself, so it can't wait as a page turn does, and letting
   the kept place go would leave the reader up to 919 px early. Reasoned from the code, not measured.
6. **epub.js can miss the first scroll in a book that opens at its top.** A spec that moved the scroll position in one
   step right after such an opening got no next chapter and no new place. Showing the first place marks the next scroll
   event as epub.js's own, and at the top there is none, so the reader's first one is taken for it. A wheel or a
   finger makes many events, so only a single step is lost.
