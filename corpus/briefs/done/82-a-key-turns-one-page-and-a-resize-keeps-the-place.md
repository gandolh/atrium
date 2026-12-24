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

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 82)". Web only; the deploy is the owner's.

**What a person sees.** In scroll view, Page Down in a book's text moves one view, not two. An EPUB stays on its
line when the window changes its size or a phone is turned, in both views. "Go" beside the page field works from a
key or a screen reader, and a mouse press asks for the page once.

**The measurement the amended decision asked for** (`progress-walk.epub`, 1000 x 700, view 550 px high, a line named
by the count of characters before it). Both halves were wrong.

| At rest | The top line | epub.js's place, kept and asked fresh | `display` of the top line in a new view | A second `display` |
|---|---|---|---|---|
| scrollTop 1100 | character 2064 | character 1401, 304 px above the view | the line 33 px below the top | 0 px |
| scrollTop 2200 | character 4333 | character 4333 | the line 919 px below the top | 0 px |

- The reported place is not stale: the kept one and the fresh one agree. It is wrong at rest when the top edge cuts
  a paragraph's last line. Then epub.js names the paragraph's start.
- The first landing in a new view is early, because the layout still grows. A second one is exact.

**What was built.**

- The keys in the text, "Go" and the test's clock, as the Decisions say.
- One anchor in `useEpubTheme` for settings and sizes, with its busy flag, generation and 180 ms timer. The paged
  view reads `rendition.location.start.cfi` on `resized`.
- Scroll view reads its own top line at every `relocated` (`topLineCfi`) and uses the last one on `resized`. A font
  change in scroll view takes its anchor the same way, so that the two paths compare the same kind of place.
- The landing is the two `display` calls `redisplayAt` already made, with the layout wait between them.

**Where it leaves the Decisions.**

- **The hook does not scroll the view itself.** The amended decision asked for a scroll of the hook's own after
  epub.js has shown the anchor. It was built and taken out: the second `display` already lands at 0 px, and the
  hook's own scroll made epub.js drop the next chapter's text, after which the layout wait never ended.
- **Two waits could leave the reader stuck at the early place, and both are repaired** in `use-epub-theme.ts`: the
  hook asks for the anchor once before it clears the views, so that it is in line behind what epub.js is still
  showing; and the wait for a text's fonts ends when the text is gone (`fontsReadyOrGone`). The layout wait also
  watches heights, which are what changes in scroll view.
- **`corpus/wiki/reader.md` was full** (200 lines, the lint's limit), so the keys and the place are on a new page,
  [reader-place.md](../../wiki/reader-place.md), and `reader.md` points to it.
- **The specs wait for the reader to rest on the line** (`restsOn`, up to 20 s). The reader shows its place again a
  moment after the last change, and a busy machine made a single look fail.

**The first walk, step by step.** Before (the hook as it was):

```
WALK 2 start 1000x700: scrollTop 1100, top character 2064, the first line -16 px from the top
WALK 2 round 1 900x650: scrollTop 795, top character 1401, the first line 289 px from the top
WALK 2 round 1 560x520: scrollTop 859, top character 1401, the first line 321 px from the top
WALK 2 round 1 420x500: scrollTop 1115, top character 1401, the first line 450 px from the top
WALK 2 round 1 1000x700: scrollTop 795, top character 1401, the first line 289 px from the top
WALK 4 start 1000x700: scrollTop 2200, top character 4333, the first line 13 px from the top
WALK 4 round 1 900x650: scrollTop 1344, top character 2612, the first line 869 px from the top
WALK 4 round 1 560x520: scrollTop 1454, top character 2561, the first line 951 px from the top
WALK 4 round 1 420x500: scrollTop 1902, top character 2522, the first line 1304 px from the top
WALK 4 round 1 1000x700: scrollTop 1293, top character 2464, the first line 920 px from the top
```

After:

```
WALK 2 start 1000x700: scrollTop 1100, top character 2064, the first line -16 px from the top
WALK 2 round 1 900x650: scrollTop 1084, top character 2064, the first line 0 px from the top
WALK 2 round 1 560x520: scrollTop 1180, top character 2064, the first line 0 px from the top
WALK 2 round 1 420x500: scrollTop 1565, top character 2064, the first line 0 px from the top
WALK 2 round 1 1000x700: scrollTop 1084, top character 2064, the first line 0 px from the top
WALK 4 start 1000x700: scrollTop 2200, top character 4333, the first line 13 px from the top
WALK 4 round 1 900x650: scrollTop 2213, top character 4333, the first line 0 px from the top
WALK 4 round 1 560x520: scrollTop 2405, top character 4320, the first line 0 px from the top
WALK 4 round 1 420x500: scrollTop 3206, top character 4326, the first line 0 px from the top
WALK 4 round 1 1000x700: scrollTop 2213, top character 4333, the first line 0 px from the top
```

**Tests.** `apps/web/e2e/reader-keys.spec.ts` has three new specs and `reader-state.spec.ts` four (paged, scroll view
from two places, pages turned at the small size). The six of the first build failed on the old code, and the old
code loses the line from both places (below). Both files: 17 passed, the ten that were there unchanged. `apps/api/test/jukebox.test.ts` passed. Each rule was broken once in a scratch copy:

- **The listener passive again:** the Page Down spec fails.
- **"Go" back on mouse down:** both "Go" specs fail.
- **The anchor read after epub.js cleared its views:** all resize specs fail.
- **A second anchor beside the hook's:** the paged and the scroll walk fail.
- **No resize anchor in the paged view:** the paged walk and the pages-turned spec fail.
- **Scroll view reads epub.js's place:** the walk from two views down fails (character 1401 for 2064). The walk from
  four views down passes, since epub.js is right there.
- **One `display` in scroll view:** both scroll walks fail.
- **The fonts wait without a way out:** both scroll walks fail.
- **The hook clears without waiting in line:** one of the two scroll walks fails, with the reader stuck at the early
  place after a fast walk. The other passes: it depends on how busy the machine is.
- **The layout wait looks at widths only:** nothing in the reader fails, so that the wait also watches heights is not
  held by a spec. The paged spec failed in that run on its own speed check: on a busy machine no walk had its four
  sizes within 100 ms.

The first three paged breaks were seen before the last change to the scroll path, which they don't touch.

**The look at a phone's size** (390 x 844, turned to 844 x 390 and back, twice): the paged view came back to
character 3324 and scroll view to 3392 both times. The pictures were looked at and are not in the repo.

**Not repaired, with their numbers:**

1. The place saved in scroll view (`use-progress-sync.ts`) is the one epub.js reports. At scrollTop 1100 that is the
   paragraph's start, 304 px before the line being read.
2. Opening a book in scroll view at a saved place, and the toolbar's switch from paged to scroll, go through one
   `display` and land early: page 5 of the fixture (character 3856) opened at character 2464.
3. A page turned or a scroll made in the moment after a resize, before the place is shown again, is undone by it.
   Reasoned from the busy flag, not measured.
