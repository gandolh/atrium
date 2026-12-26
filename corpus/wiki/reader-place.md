---
summary: Where the EPUB reader is and how it stays there. One function names the place for what is saved and for what is kept (`placeNow` in epub-place.ts; scroll view reads its own top line, because epub.js can name a paragraph's start), a place is shown twice because the first landing is early (opening, the view switch, a resize, a changed setting, with the numbers), a reader's move made right after a resize waits for the kept place, a scroll made then is added up and done again from it, react-reader is given the place once per view, what a key does inside a book's text, and how "Go" beside the page field commits. Read before touching epub-place.ts, use-epub-theme.ts, EpubReader's place, the EPUB key listener or PageJumpInput.
updated: 2026-12-26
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
- A busy flag holds the anchor from the first change until it is shown, so four sizes one after the other keep one place.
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

So in scroll view the reader's place is read from the top line itself (`placeNow` in
`apps/web/src/reader/epub/epub-place.ts`: the first character of the first line that reaches below the view's top
edge). The hook notes it at every `relocated` event and uses the last one when `resized` comes. A font change in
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

**A page turned right after a resize** waits. Every move the reader makes with a key, a tap, a swipe, a button or a
jump goes through the function `useEpubTheme` returns (`whenPlaceHolds`). It runs at once, or once the anchor is shown
again. Before, the anchor undid the move. Letting the anchor go instead was tried and is worse: right after a resize
epub.js has laid out 3020 px of a chapter that is 5436 px wide, takes page 5 for the last one, and turns to the next
chapter.

**A scroll right after a resize** can't wait, because the browser makes it by itself, and showing the anchor undoes it.
Letting the anchor go for it would leave the reader up to 919 px early. So in scroll view `listenToScrolls` adds up what
the wheel and the finger do while the busy flag is on, and `scrollOn` does it again once the anchor is shown.

- The distance is taken from the events, not from the scroll position, which epub.js moves in the same moment. What the
  text runs on after the finger is up isn't counted.
- Each text is listened to, for its events stay in its frame, and so is `.epub-container`: twice after a resize there is
  no text for a moment, and the wheel is heard there.
- A finger that is down is waited for, before the text is cleared and before the anchor is shown for the last time. A
  finger on a text that is cleared isn't heard any more, and it is taken as lifted.
- The place it leads to is saved: epub.js tells of a place it has shown a frame later, and by then the scroll is made.

Measured on 2026-12-26 with the same fixture, from 1000 x 700 to 900 x 650 and back, 300 px down by a wheel or by a finger
that rests before it lifts. How far the line that was on top ends above it, by the time between the resize and the scroll:

| | 20 to 220 ms | 260 to 350 ms | 400 ms and later |
|---|---|---|---|
| Wheel, before | 0 px | 0 px | 300 px |
| Finger, before | 0 px | not told apart from the text running on | the same |
| Wheel, after | 300 px | 300 px | 300 px |
| Finger, after | 300 px | 300 px | 296 to 300 px |

## The place that is saved, and a book that is opened or switched

`EpubReader` puts `placeNow` into the reader store at every `relocated` event, and `use-progress-sync.ts` saves what
the store holds. In paged view that is epub.js's start of the page. In scroll view it is the top line, with two cases
where epub.js's place is taken instead: a chapter without text is at the top (a cover, a full-page picture), or no
line is in the view. There the next line can be a chapter further on, and the book would open past the picture.

react-reader is given a place once per view (`EpubText`). It shows every new place it is given, so passing the saved
place back would move the text under the reader by the cut part of the top line (16 px in the fixture). Turning the
view to paged or scroll mounts a new `EpubText`, which opens where the reader is.

A place shown once in a new view lands early, so the effect in `EpubReader` that waits for the first `relocated` shows
it again when the layout holds, with the same `showAgain` as the resize. It takes the place each view opened at. It
used to take the place the book was opened at, for every view: a new book had none and was shown once after a switch,
and a book opened at a saved place went back to it when the view was switched.

Measured on 2026-12-24 with the same fixture and size, before and after:

| | From scrollTop 1100 | From scrollTop 2200 |
|---|---|---|
| The place saved, before | 1401 for the top line 2064, 304 px above the view | 4333, right |
| The place saved, after | 2064 | 4333 |
| Closed and opened again, before | 0 px from the saved place, so 288 px from the line that was left | 0 px |
| Closed and opened again, after | 0 px from the line that was left | 0 px |
| Paged, then scroll, by the toolbar, before | the paged view's first line 1 px below the top | 179 px below the top (2464 for 2793) |
| Paged, then scroll, by the toolbar, after | 0 px | 0 px |

Opening was exact before, so its own steps are as they were. Before, the switch to paged view also missed: from
character 4333 it showed the page that starts at 2793. Now it shows the page that holds the line (3856).

A place saved early before this change opens early once, and is saved right the next time the reader rests. The percent
beside the bar is still counted from epub.js's place, so in scroll view it can be a paragraph behind.

## "Go" beside the page field

A mouse press on "Go" keeps the focus in the field (`preventDefault` on mouse down). The click takes the focus out,
and losing the focus is what commits the number, once. A click that no mouse press came before, from a key or a
screen reader, commits the same way. If the field had no focus, the number was used already.

## Tests

`apps/web/e2e/reader-keys.spec.ts` (the keys in the text, "Go") and `apps/web/e2e/reader-state.spec.ts` ("an EPUB's
place when the window changes its size": both views through 900 x 650, 560 x 520, 420 x 500 and back, twice, then the
four sizes with no wait between them; scroll view from two places, one of them the cut last line above; pages turned at
the small size), with "an EPUB's place in scroll view, saved, opened again and switched" and "a move made at once
after the window changed its size" (the wheel and the finger too) beside it. No spec there measures how long the machine took. Browser specs are not
in `npm run check`.
