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
