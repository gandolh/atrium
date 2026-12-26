# Brief 103: Closing a book while it starts no longer breaks the next one

**Depends on:** 102 (the walk that shows it opens a pair from Home).

**Builder:** Opus: it starts with showing a fault nobody has traced.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Opening the original from Home right after reading its copy ended in "Couldn't load the reader" in 2 of 6 tries. One
try logged a TypeError on `removeEventListener`. The likely cause is that the copy's EPUB view is closed while it is
still starting.

Seen by the builder of briefs 84 and 86. The cause is read in the packages, not shown: in epub.js 0.3.93, `start()`
makes the view manager (`node_modules/epubjs/src/rendition.js:212-268`), and the manager gets its container one step
of the queue later, on the next frame. Closed in between, `destroy()` (`:841`) calls the manager's `destroy()`, and
`removeEventListeners` (`node_modules/epubjs/src/managers/default/index.js:134-145`,
`node_modules/epubjs/src/managers/continuous/index.js`) reads a container that isn't there. React then shows the error
page of `apps/web/src/reader/ReaderChunkErrorBoundary.tsx`. That boundary has the same place in the tree for both
readers (`apps/web/src/routes/read.tsx:190-208`), so the next book gets the page. Its text is at `:186`.

## Decisions

All settled. None is open.

- **The repair is where the reader gets the rendition** (`onGetRendition`,
  `apps/web/src/reader/epub/EpubReader.tsx:247`): a rendition closed before its manager has rendered empties its queue
  and lets go of the manager. One that has rendered closes as today.
- **The error page isn't made to swallow it,** because it would hide real failures too.
- **The package isn't patched.** `apps/web/src/reader/epub/epub-page-map.ts:124-130` already guards the same call for
  its own hidden view.
- **`draw: no`:** a wrong page no longer comes up.

## Files you OWN

- `apps/web/src/reader/epub/EpubReader.tsx`, or a small new module beside it for the closing
- `apps/web/e2e/reader-state.spec.ts`

## Files you must NOT touch

- `apps/web/src/reader/ReaderChunkErrorBoundary.tsx`, `apps/web/src/routes/read.tsx`, `package.json`

## What to do

1. Show it: in a spec, hold `requestAnimationFrame` back once the EPUB has started, leave the book, let it go. The
   page or the TypeError must come up. If it doesn't in both view modes, stop, write what you tried, and repair
   nothing.
2. Make the repair and see the spec pass in paged and in scroll view.
3. Do the walk from the finding 20 times: read in the copy, Home, open the original with "Show original".

## Acceptance

- The spec fails on the old code with that TypeError and passes on the new.
- The walk shows the error page 0 times in 20, with nothing in the browser's console about `removeEventListener`.
- The other specs in `apps/web/e2e/reader-state.spec.ts` pass unchanged.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 103)". Web only: a wrong page no longer comes up. The owner deploys the
web app.

- **The fault is shown, in both view modes.** The spec holds back epub.js's own queue, which takes a step a frame, lets
  it through one step at a time, and leaves the book after none, one, two steps and so on until the text has its place on
  the page. On the old code, four runs of four: "reading 'removeEventListener'" after two steps, where the brief put it,
  and two more that nobody had seen: "reading 'package'" when it is closed before the start, and "reading 'length'" from
  the steps that go on after it. The last two reach only the browser's console.
- **The page itself came up in 7 of 20 walks** on the code from before brief 102: read in the copy, Home, open the
  original. With the repair alone on that same code it came up in 0 of 20, with an empty console.
- **The repair is `canCloseWhileStarting` in `reader/epub/epub-closing.ts`,** called where the reader gets the rendition.
  A rendition that is closed before its manager has rendered empties its queue and lets go of the manager. One that has
  rendered closes as before. It is set on the one rendition, so the package stays as it is.
- **The walk of this brief,** with "Show original" pressed as soon as the button was there: 0 of 20, nothing in the
  console. It is 0 of 20 without the repair too, because brief 102 no longer draws the loaded copy while the server is
  asked. So the spec and the walk above are what shows the repair.
- **Broken once in a scratch copy:** with the queue left as it is the spec fails on "reading 'package'", and with the
  manager kept on "reading 'removeEventListener'". A third break isn't caught by any test: letting go of a manager that
  has rendered as well. The screen shows nothing of it, it would only leave that manager's listeners on the window.
- **Checks:** `reader-state.spec.ts` whole with one worker (22), the others in it unchanged; `check:fast` and
  `check:conventions` pass. The full `npm run check` runs once for briefs 102 to 105, after the last of them.
- **Not run:** a phone, and the image build.
