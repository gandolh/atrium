# Brief 92: A book in scroll view opens on the line it was left at

**Depends on:** none. Brief 82 is built: its hook keeps the line through a resize, and its helpers are reused here.

**Builder:** Opus: two places where epub.js's own answer is a little wrong, measured before anything is changed, and
specs that hold a line to the pixel without waiting a set time.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from [what the resize brief left](../../todos/what-the-resize-brief-left.md), items 1 to 4.

## Context

[The reader-place page](../../wiki/reader-place.md) has brief 82's measurements on `progress-walk.epub` at 1000 x 700.
Two of them are about scroll view outside a resize, and brief 82 left both as they were:

- **The saved place can be a paragraph early.** In scroll view the place that is saved is the one epub.js reports
  (`EpubReader.tsx`, `onLocationChanged` into the reader store, saved by `apps/web/src/lib/use-progress-sync.ts`).
  When the view's top edge cuts a paragraph's last line, epub.js names the paragraph's start: at scrollTop 1100 the
  top line starts at character 2064 and the reported place is character 1401, 304 px above the view. Brief 82 wrote
  `topLineCfi` in `apps/web/src/reader/epub/use-epub-theme.ts` for its own anchor; the saved place doesn't use it.
- **A place shown once in a new view lands early.** `display(cfi)` scrolls while the new view's layout still grows:
  33 px and 919 px early in the two cases measured. Shown a second time once the layout holds, it is exact. The
  resize hook does that (`redisplayAt`). Opening a book has its own second step (`EpubReader.tsx`, the effect that
  waits for the first `relocated`, then `settledLayout`, then `jumpTo(opening)`). The hand-off before brief 82 saw a
  book saved on page 5 (character 3856) open at character 2464 in scroll view; nobody has measured since whether the
  early landing, the early saved place or both made that number. The toolbar's switch from paged to scroll mounts a
  new view with the current place and has no second step that anyone has read.

Two smaller things from the same hand-back: a page turned in the 180 ms after a resize may be undone when the hook
shows its anchor (reasoned from the code, never seen), and the spec helper `fastWalks` in
`apps/web/e2e/reader-state.spec.ts` asserts that one of its walks took at most 100 ms, which failed once on a busy
machine.

## Decisions

- **Measure first, with the fixture and helpers brief 82 left** (`restsOn`, a line named by the characters before
  it). Three numbers for scroll view at 1000 x 700, each from two rest positions (scrollTop 1100, where the top edge
  cuts a last line, and 2200): the place saved; the top line after the book is closed and opened again; the top line
  after paged, then scroll, by the toolbar. They go into the outcome and onto the reader-place page before the repair.
- **In scroll view the saved place is the top line.** One function answers "where is the reader" for the store and
  for the hook: `placeNow` moves out of `use-epub-theme.ts` into a module of its own beside it and `EpubReader.tsx`
  reports that place in scroll view. Paged view keeps epub.js's start, which is right there. Rejected: correcting the
  place when it is read back (the server and other devices would still hold the early one).
- **A place is shown in a fresh view by one function, twice.** Opening and the toolbar's switch go through the same
  "show, wait for the layout to hold, show again" that the resize uses, in place of their own steps where they have
  one. If the measurement shows that opening already lands exactly, leave opening alone and say so.
- **The reader's own move wins.** If the spec for "a page turned right after a resize stays turned" fails on today's
  code, the hook drops its pending anchor when the reader moves by key, tap or scroll before the anchor is shown. If
  it passes, nothing changes and the outcome says the fault isn't there.
- **`fastWalks` stops measuring the machine.** It keeps "more than one resize arrived before the reader rested" and
  drops the 100 ms line. What made the walk fast was never the point; that the anchor survives several sizes in one
  wait is, and `restsOn` already holds that.
- **Old saved places stay as they are.** A place saved early before this brief opens early once and is saved right
  the next time the reader rests. No migration.

## Files you OWN

- `apps/web/src/reader/epub/use-epub-theme.ts`, a new module beside it for the place, `EpubReader.tsx` (how the place
  is reported, the opening effect, what the flow switch does), `apps/web/e2e/reader-state.spec.ts`.
- `corpus/wiki/reader-place.md`, the todo (items closed), the log and this brief's closeout.

## Files you must NOT touch

- `apps/web/src/lib/use-progress-sync.ts` and anything in `apps/api`: what is saved changes because what is reported
  changes, not because the saver does.
- The PDF reader. The paged view's behaviour, apart from sharing the function.

## What to do

1. Measure the three numbers from both rest positions on today's code. Write them down.
2. Specs first, each seen to fail where the measurement says today is wrong: the saved place names the top line
   (read it back from the store or the request the saver sends, without a set wait); close and open again in scroll
   view rests on the same line, from both positions; paged then scroll by the toolbar rests on the line that was the
   paged view's first; a page turned right after a resize stays turned.
3. The module for the place, then the reported place in scroll view.
4. Opening and the switch through the shared two-step show, where the measurement asks for it.
5. The pending anchor and the reader's own move, if its spec failed.
6. `fastWalks` without its 100 ms line. Break each new rule once in a scratch copy and name the spec that caught it.
7. A look on a phone size (390 x 844): open a book saved in scroll view; the first line is the one left.
8. The reader-place page, the gate, the closeout.

## Acceptance

- In scroll view at rest, the saved place is the first character of the top line, from both rest positions.
- A book closed and opened again in scroll view rests with that line at the top, 0 px, from both rest positions.
- Paged to scroll by the toolbar rests on the line that was first on the paged view's page.
- A page turned within 180 ms of a resize stays turned, or the outcome says that it always did.
- The resize specs of brief 82 pass unchanged, and no spec asserts on how long the machine took.
- `npm run check` exits 0; the two reader spec files pass with one worker. Web only; the owner deploys the client.

## Outcome (2026-12-25)

Built in the commit whose subject ends in "(brief 92)". Web only; the deploy is the owner's.

**What a person sees.** In scroll view a book opens on the line it was left at. Turning the view from paged to scroll
and back keeps the page, also in a book that was opened at a saved place, where the switch went back to that place.
A page turned in the moment after the window changed its size stays turned. No word on the screen changed.

**The numbers** (`progress-walk.epub`, 1000 x 700, a line named by the count of characters before it):

| | scrollTop 1100, top line 2064 | scrollTop 2200, top line 4333 |
|---|---|---|
| The place saved, before | 1401, 304 px above the view | 4333 |
| The place saved, after | 2064 | 4333 |
| Closed and opened, before | 0 px from the saved place, 288 px from the line that was left | 0 px |
| Closed and opened, after | 0 px from the line that was left | 0 px |
| Paged, then scroll, before | 1 px below the top | 179 px below the top (2464 for 2793) |
| Paged, then scroll, after | 0 px | 0 px |

Chapters 3 and 4, with a chapter above them in the view, also land at 0 px after an opening and after a switch.

**What was built.**

- `apps/web/src/reader/epub/epub-place.ts`: `placeNow` (where the reader is), `showAgain` (a place shown again when
  the layout holds) and what they need, moved out of `use-epub-theme.ts`.
- `EpubReader` puts `placeNow` into the store at every `relocated`. react-reader gets the place once per view
  (`EpubText`). Given the saved place back, it would show it and move the text by 16 px.
- Opening was exact, so its steps are as they were. They also run after a switch, and there they showed the place the
  *book* was opened at, or nothing in a new book. They now take the place each view opens at, through `showAgain`.
- `fastWalks` counts that more than one size arrived before the reader rested, in each of two walks, and that the line
  holds after both. It no longer reads a clock.

**Where it leaves the Decisions.**

- **The hook doesn't drop its anchor for the reader's move; the move waits for it.** The spec failed on the old code,
  so a repair was due. The one the Decision asks for was built and measured first: the page turned right after the
  resize went to the first page of the next chapter. epub.js had laid out 3020 px of a chapter 5436 px wide, and took
  page 5 for its last. So a key, a tap, a swipe, a button or a jump runs once the anchor is shown again, less than half a
  second later.
- **A scroll by wheel or finger in that moment is still undone.** The browser makes it, so it can't wait, and dropping
  the anchor for it would leave the reader up to 919 px early. It is item 5 of
  [the todo](../../todos/what-the-resize-brief-left.md). Reasoned, not measured.
- **Scroll view has two cases without a top line,** where epub.js's place is saved as before: a chapter without text
  at the top of the view, and a view with no line in it. Without them a book left on its cover would open at the
  chapter after it.

**Tests.** `apps/web/e2e/reader-state.spec.ts` has eleven new specs. On the old code these failed: the place saved two views
down, the switch from both positions, the book opened at a saved place and then switched, and the three moves made
right after a resize. The place saved four views down passed, as the measurement says. The other three guard the
repair and pass on the old code: the text doesn't move when the place is saved, and the two pictures. Each rule was
broken once in a scratch copy:

- **The store takes epub.js's place:** the place saved two views down fails (1401 for 2064).
- **react-reader is given the saved place back:** the scroll that rests where it was made fails (1084 for 1100).
- **The second show takes the place the book was opened at:** the switch four views down and the book opened at a
  saved place fail. The switch two views down passes.
- **A place is shown once:** the two places saved and both switches fail.
- **A move runs at once:** all three moves fail.
- **A move drops the anchor:** the page turned and the view turned in scroll view fail. The page asked for by its
  number passes, since a jump doesn't start from the place.
- **A chapter without text is passed over:** the page of only a picture fails.
- **A line below the view counts:** the picture at a chapter's end fails.

**The look at a phone's size** (390 x 844, scroll view, two views and 137 px down): the first line when the book was
left and when it was opened again is the same, character 1826, at 0 px. The pictures were looked at and are not in the
repo. With the browser slowed eight times, chapters 1 and 3 land at 0 px too, opened and switched.

**Checks.** `npm run check` exits 0. With one worker, `reader-state.spec.ts` and `reader-keys.spec.ts`: 28 passed, brief
82's resize specs among them, unchanged but for `fastWalks`. `progress.spec.ts`, `reading-place.spec.ts` and
`progress.replay.spec.ts`: all passed on the final code. `swipe.spec.ts` needs a book in the library, and passes with
one. Not run: a real phone, and the image build, which is the owner's.
