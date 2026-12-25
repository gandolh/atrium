# Brief 105: A scroll right after the window changes its size is kept

**Depends on:** 103 (same reader and spec file).

**Builder:** Opus: it moves the reader's place.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When the window changes its size, the EPUB reader shows the kept place again about half a second later. In scroll
view, a scroll made with the wheel or a finger in that moment is undone. Page turns wait for the kept place since
brief 92; a scroll can't wait, because the browser makes it.

`showAnchorSoon` (`apps/web/src/reader/epub/use-epub-theme.ts:216-232`) shows the place 180 ms after the last change,
and `busyRef` is true until then. `corpus/wiki/reader-place.md:74-79` lists the scroll as still undone. Reasoned from
the code by the builder of brief 92, not measured.

## Decisions

All settled. None is open.

- **The kept place stays.** Letting it go leaves the reader up to 919 px early, which brief 92 measured.
- **What the reader scrolls while the place is on its way is added up and applied after it is shown.** The distance is
  taken from the wheel events and the finger's moves, not from the scroll position, because epub.js moves that itself
  in the same moment.
- **Scroll view only.** The paged view has no free scroll, and its swipe already waits.
- **The events are listened for in each text epub.js shows,** because they don't leave the frame and epub.js doesn't
  pass the wheel on.
- **A fling that runs on after the finger is up isn't counted.** Only what the finger did is.

## Files you OWN

- `apps/web/src/reader/epub/use-epub-theme.ts`, `apps/web/e2e/reader-state.spec.ts`
- `corpus/wiki/reader-place.md`, the lines about the scroll

## Files you must NOT touch

- `apps/web/src/lib/use-progress-sync.ts`, the PDF reader

## What to do

1. Measure it in a spec: scroll view, change the size, turn the wheel by 300 px within 100 ms, wait until the place
   rests, and compare the top line with the one 300 px below the kept place. If the scroll isn't undone, stop, write
   the numbers on the reader-place page, and change nothing.
2. Make the change and see the spec pass. Add the same with a finger's drag.
3. Write the numbers before and after onto the page.

## Acceptance

- After a resize and a scroll of 300 px, the reader rests within one line of 300 px below the kept place.
- Without a scroll, the resize specs of briefs 82 and 92 pass unchanged.
- `npm run check` exits 0.
