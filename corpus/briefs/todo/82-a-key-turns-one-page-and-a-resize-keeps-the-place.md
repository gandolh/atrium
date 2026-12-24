# Brief 82: A key turns one page, and a resize keeps the place

**Depends on:** none.

**Builder:** Opus: the place is kept across timers, a layout and a debounce.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from notes the builders of 59, 66 and 69 left. The code was read again and the first two points were
measured the same day. Line numbers are from that day.

## Context

Three small things in the reader, and one in a test.

**Page Down in a book's text goes two pages in scroll view.** With the focus in the text, the browser scrolls and
Atrium scrolls as well. Measured with epub.js 0.3.93 and `apps/web/e2e/progress-walk.epub` in Chromium, in a view
700 px high:

| Key | The browser alone | Today | With a listener of our own |
|---|---|---|---|
| Page Down | 612 px | 1312 px | 700 px |
| Space | 0 px | 700 px | 700 px |

So 612 px of text go by unread. Space is right in Chromium. The page's own handler stops the browser
(`apps/web/src/reader/chrome/use-page-nav-keys.ts:43`). The one for the text can't
(`apps/web/src/reader/epub/EpubReader.tsx:434-443`): epub.js listens with `{ passive: true }`
(`epubjs/src/contents.js:895`), and there `preventDefault` does nothing.

**An EPUB's place moves back when the window changes its size.** epub.js answers every resize by showing the start of
the page it was on (`epubjs/src/rendition.js:464-481`). The new page starts a little earlier, and the next resize begins
from there. Six sizes and back to the first one took page 5 of a chapter to page 1, and scroll view lost a line or two
each round. The place is saved on the way. Turning a phone and back does the same. Showing the first place again after
each resize gave page 5 every time.

A change of the font has this solved: `useEpubTheme` keeps one place while several settings change
(`apps/web/src/reader/epub/use-epub-theme.ts:199-242`, `keepOrTakeAnchor` in 255-262).

**"Go" beside the page field answers a mouse only.** It works on mouse down
(`apps/web/src/reader/chrome/PageJumpInput.tsx:71-75`). A screen reader and a key send a click, and a click does nothing.
One press of the mouse also asks for the page twice, once there and once when the field loses its focus (line 54).

**A test measures with the clock on the wall.** `apps/api/test/jukebox.test.ts:219-234` takes two times with
`Date.now()`. That clock can step while the test runs, and then the test fails for no reason.

## Decisions

All settled. None is open.

- **The text gets a key listener of its own,** not passive, that asks `pageTurnFor` and stops the browser when the key
  turns a page. It replaces `rendition.on("keydown", onKey)`. It is added with `rendition.hooks.content.register`, and
  to the texts that are there already (`rendition.getContents()`). Every browser then does the same, also one that
  scrolls on Space.
- **A resize uses the anchor of `useEpubTheme`,** with the same busy flag, generation and 180 ms timer. Two anchors
  would work against each other at 520 px, where a resize also changes the theme (`use-epub-theme.ts:183`).
- **The anchor is taken on the rendition's `resized` event from `rendition.location.start.cfi`.** epub.js has cleared
  its views by then, so `startCfi` finds nothing.
- **Amended 2026-12-24, after the first build measured it: in scroll view the anchor is not read on `resized`.** There
  `rendition.location.start.cfi` gave a place 300 to 850 px early on the first resize (a view at 1100 px came back at
  795). The paged view keeps the decision above. For scroll view, first find which half is wrong, with numbers: the
  place epub.js reports once a scroll has settled (asked fresh with `rendition.currentLocation()`, against the kept
  `rendition.location`), or where `display(cfi)` lands in a new view. Then:
  - if the reported place is stale, the hook keeps the anchor itself from the last settled scroll, asked fresh before
    any resize, and never reads it on `resized`;
  - if the landing is early, the hook lands the anchor itself after epub.js has shown it: it finds the anchor's range
    in the new layout and scrolls so that the range's top is the view's top, under the same busy flag, generation and
    timer;
  - if both are wrong, both.
  How the hook knows that the layout has stopped changing is the builder's to choose, and the walk with four sizes
  inside 100 ms is its proof. If the reported place is also wrong at rest, with no resize, then the place that is
  saved in scroll view is wrong too: that is `use-progress-sync.ts`, which this brief doesn't touch, so it is
  written down with its numbers and gets a brief of its own.
- **What is saved after a resize is the start of the page on screen,** as after a change of the font. It is never more
  than one page before the anchor, and it no longer adds up.
- **"Go" keeps the focus in the field on mouse down and works on click.** The click takes the focus out of the field,
  and that commits the number, once. If the field has no focus, the number was used already.
- **The test uses `performance.now()`,** as `apps/api/test/connection.ts` does.

## Files you OWN

- `apps/web/src/reader/epub/EpubReader.tsx` (the key handler only), `use-epub-theme.ts`
- `apps/web/src/reader/chrome/PageJumpInput.tsx`
- `apps/web/e2e/reader-keys.spec.ts`, `reader-state.spec.ts`, `apps/api/test/jukebox.test.ts` (the four times)
- `corpus/wiki/reader.md`: the keys, and the place after a resize

## Files you must NOT touch

- `use-page-nav-keys.ts`: the rule for which key turns a page stays
- `epub-page-map.ts`, the PDF reader, `use-progress-sync.ts`

## What to do

1. Write the browser tests first and see them fail: Page Down in the text in scroll view, a click on "Go" without a
   mouse down, and the resize below.
2. Make the three changes, then the one in the API's test.
3. Read a book on a phone's size, turn it to landscape and back, in both views.

## Acceptance

- In scroll view, Page Down, Page Up and Space in the text each move by one view height.
- An EPUB is on page 5 of a chapter at 1000 x 700. The window goes through 900 x 650, 560 x 520, 420 x 500 and back,
  twice. The same line is at the top, in the paged and in the scroll view. The same when the four sizes follow each
  other within 100 ms.
- After a page turn at the small size, the way back starts from the new page.
- "Go" jumps on a click that no mouse down came before, and on a mouse press it asks for the page once.
- The tests that are in `reader-keys.spec.ts` and `reader-state.spec.ts` today pass unchanged.
- `npm run check` exits 0. Deploy step: web only, the owner's.
