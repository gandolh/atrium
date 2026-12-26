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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 105)". Web only. The owner deploys the web app.

- **Measured first, and the scroll was undone whole.** In scroll view a wheel of 300 px up to 340 ms after the resize left
  the reader at the kept place, 0 px on. From 400 ms on it was kept. A finger's drag was undone the same way. The numbers
  are on [the reader-place page](../../wiki/reader-place.md).
- **After the change the reader rests exactly 300 px on,** at every one of eleven moments between 20 and 600 ms, with the
  wheel and with a finger that rests before it lifts (296 to 300 px with a finger from 420 ms on, where the browser
  scrolls by itself). A stream of ten wheel events across the moment the place is shown ended within 30 px, one event.
- **How:** while the place is on its way, `listenToScrolls` in `use-epub-theme.ts` adds up what the wheel and the finger
  do, and `scrollOn` does it again once the place is shown. Scroll view only.
- **Two things go past the words of the Decisions, both for the same end:**
  - **The view around the texts is listened to as well.** A resize clears the text twice, and for that moment the wheel
    and the finger are over the empty view.
  - **A finger that is down is waited for** before the text is cleared and before the place is shown for the last time.
    Without that a drag was counted in part, 25 to 150 of 300 px, because a finger on a text that is gone isn't heard any
    more. A finger whose text the resize itself clears is taken as lifted, so nothing waits for it.
- **Three specs in `reader-state.spec.ts`** failed on the old code, each with the line 300 px off: the wheel, a slow drag
  that starts right after the change, and one that starts once the text is there for the second time. The wheel's spec
  also holds that the place it leads to is saved, and that a wheel turned at rest isn't counted at the next change.
- **Broken once in a scratch copy, and a spec failed:** the count that also runs at rest, and the text cleared under the
  finger.
- **Not caught by a spec, and said here:** without listening to the empty view the specs pass, because no spec can hit that
  moment surely. Measured, the wheel at 200 and 215 ms after the resize was then lost whole. And with the top line noted
  before the scroll in place of after it they pass too: it only counts for a second resize within a frame or two.
- **The earlier resize cases** of `reader-state.spec.ts` pass unchanged: the walks through the sizes, the page turned, the
  view turned and the page asked for by its number.
- **Checks:** whole, with one worker: `reader-state.spec.ts` (25), `reading-place.spec.ts` (54), `reader-keys.spec.ts` (8)
  and `swipe.spec.ts` (1). After them one type was written out, which changes nothing that runs. The full `npm run check`
  exits 0 on the finished code, for briefs 102 to 105. Its first run failed on that type.
- **Not run:** a phone, a mouse wheel in Firefox, and the image build.
