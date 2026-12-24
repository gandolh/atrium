---
summary: How the EPUB reader keeps its place when the window changes its size or a reading setting changes (one anchor in useEpubTheme, a busy flag, a 180 ms timer; scroll view reads its own top line, because epub.js can report a paragraph's start there, and is shown twice, because the first landing is early, with the numbers), what a key does inside a book's text, and how "Go" beside the page field commits. Read before touching use-epub-theme.ts, the EPUB key listener or PageJumpInput.
updated: 2026-12-24
---

# The EPUB reader's place, its keys in the text, and "Go"

Split from [reader.md](reader.md) on 2026-12-24, when that page was full.

## Keys in a book's text

A book's text is in a frame, so the page's key handler (`use-page-nav-keys`) never hears a key pressed there.
`EpubReader` gives every text a `keydown` listener of its own: `rendition.hooks.content.register` for the texts to
come, `rendition.getContents()` for the ones already shown. It asks `pageTurnFor`, the rule the page's handler uses,
and stops the browser when the key turns a page.

epub.js's own `keydown` event can't stop the browser, because it listens passively. With it, Page Down in scroll view
moved two views: the browser's own scroll and Atrium's. Now Page Down, Space and Page Up each move one view height
(650 px in a view 650 px high).

## The place after a resize or a changed setting

`useEpubTheme` (`apps/web/src/reader/epub/use-epub-theme.ts`) keeps one anchor, `{ cfi, landed }`, for every change
that lays the text out again: the font, the spacing, the margins, the theme and the window's size.

- 180 ms after the last change it shows the anchor again (`showAnchorSoon`). One timer serves all changes.
- A busy flag holds the anchor from the first change until it is shown, so four sizes inside 100 ms keep one place.
- A generation number drops a redisplay that a later change overtook.
- Once shown, the hook notes where the reader is (`landed`). The next change keeps the old anchor while the reader is
  still there, so a walk through several sizes comes back to the first line. A turned page or a scroll makes a new one.

There is one anchor on purpose. At 520 px a resize also changes the theme, and two anchors would undo each other.

**A resize.** epub.js clears its views and shows the start of the page it was on. That start is a little earlier at
the new size, and the next resize began from there: six sizes took page 5 of a chapter to page 1. The hook listens to
the rendition's `resized` event. By then there is no text left to ask, so the paged view takes
`rendition.location.start.cfi`, the last place epub.js reported.

**Scroll view asks epub.js for neither the place nor the landing.** Measured on 2026-12-24 with
`apps/web/e2e/progress-walk.epub` at 1000 x 700, the view 550 px high. A line is named by the count of characters
before it.

| At rest | The top line | epub.js's place, kept and asked fresh | `display` of the top line in a new view |
|---|---|---|---|
| scrollTop 1100 | character 2064 | character 1401, 304 px above the view | the line 33 px below the top |
| scrollTop 2200 | character 4333 | character 4333 | the line 919 px below the top |

- The reported place is not stale: `rendition.location` and `rendition.currentLocation()` agree. It is wrong when the
  top edge cuts a paragraph's last line. epub.js looks for the first word of that paragraph that starts below the
  edge, finds none, and names the paragraph's first word.
- `display(cfi)` scrolls while the new view's layout still grows, so it lands above the line and stays there.

So in scroll view the hook reads the top line itself at every `relocated` event (`topLineCfi`: the first character of
the first line that reaches below the view's top edge), and uses the last one when `resized` comes. A font change in
scroll view takes its anchor the same way.

The landing needed no scroll of the hook's own. `redisplayAt` shows the anchor, waits until the layout has stopped
changing (`settledLayout`, which watches widths and heights), and shows it again. Measured, that second `display`
puts the line 0 px from the top at both positions.

Two things in that path could leave the reader stuck at the early place, and both showed on a busy machine:

- `redisplayAt` clears the views before it shows the anchor. A resize makes epub.js show a text of its own first,
  and in scroll view that includes loading the next chapter under it. Clearing while that loads left epub.js's
  queue waiting for a text that was gone, and nothing was shown after it. The hook now asks for the anchor once
  before it clears, which puts it in line behind whatever epub.js is still showing.
- `settledLayout` waited for each text's `document.fonts.ready`. A text that epub.js drops while its fonts load never
  says so, and the wait never ended. The wait for a text now also ends when the text is gone (`fontsReadyOrGone`).

What is saved after a resize is the start of what is on screen, as after a font change. It is never more than a page
before the anchor, and it no longer adds up.

**Not repaired, with their numbers:**

- The place saved in scroll view (`use-progress-sync.ts`) is the one epub.js reports. In the case above it is the
  paragraph's start, 304 px before the line being read.
- Opening a book in scroll view at a saved place goes through `display(cfi)` alone, and so does the toolbar's switch
  from paged to scroll. Both land early: page 5 of the fixture (character 3856) opened at character 2464.

## "Go" beside the page field

A mouse press on "Go" keeps the focus in the field (`preventDefault` on mouse down). The click takes the focus out,
and losing the focus is what commits the number, once. A click that no mouse press came before, from a key or a
screen reader, commits the same way. If the field had no focus, the number was used already.

## Tests

`apps/web/e2e/reader-keys.spec.ts` (the keys in the text, "Go") and `apps/web/e2e/reader-state.spec.ts` ("an EPUB's
place when the window changes its size": both views through 900 x 650, 560 x 520, 420 x 500 and back, twice, then the
four sizes inside 100 ms; scroll view from two places, one of them the cut last line above; pages turned at the small
size). Browser specs are not in `npm run check`.
