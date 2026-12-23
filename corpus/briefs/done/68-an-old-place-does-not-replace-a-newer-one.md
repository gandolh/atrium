# Brief 68: An old reading place does not replace a newer one

**Depends on:** 66, which changes the same progress calls.

**Builder:** Opus: which place wins, in the reader's open path and on the server.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A phone with a downloaded book can send a person back to pages they read days ago, on every device. It happens in two
ways, both seen in a browser on 2026-12-22.

- **After reading without network.** The phone keeps its place with the time it was read and sends it the next time
  Home opens (`apps/web/src/lib/use-progress-sync.ts:109-135`). It never looks at that time, and the server stamps the
  place with now (`apps/api/src/features/library/routes.ts:323`). The phone stopped on page 5 offline, a laptop read
  on to page 20, the phone opened Home, and the place was page 5 everywhere.
- **On opening a downloaded book without Home,** for example when Android reloads the reader. The open path takes the
  place kept on the phone and doesn't ask the server (`apps/web/src/lib/use-hydrate-book.ts:108-120`). The book opened
  on page 20 while the server had page 22, and 1.2 seconds later the server had page 20.

The wiki page `pwa.md` says to look at this again once the API returns the time of the last reading. It does now, as
`lastReadAt`.

## Decisions

All settled. None is open.

- **The later reading wins, not the later sending.** The offline flush sends `readAt`, the time kept on the phone.
- **The server decides.** When its own row is later than `readAt` it changes nothing and answers 200 with the place it
  has. When not, it stores `readAt` as the time, or now if `readAt` lies in the future. A write without `readAt` works
  as today.
- **The phone takes the place in the answer** and marks its row as sent.
- **A downloaded book asks for the server's place when it opens** and waits 2 seconds at most, then uses its own. A
  place that was already sent gives way to the server's. One that wasn't is flushed first.
- **When the answer didn't come in time, the phone's own place is sent only after the first page turn.** The write in
  `routes/read.tsx` that remembers which of two converted copies was open stays as it is.

## Files you OWN

- `packages/shared/src/library-book.ts` (`updateProgressSchema`), `apps/api/src/db/profiles-store.ts`,
  `apps/api/src/features/library/routes.ts` (the progress route) and a test
- `apps/web/src/lib/use-progress-sync.ts`, `use-hydrate-book.ts`, `library-api.ts`, `offline-store.ts`
- `corpus/wiki/pwa.md`, the sentence about the missing time

## Files you must NOT touch

- The reader's engines, the players

## What to do

1. Test the route: an older `readAt`, a newer one, one in the future, and none.
2. Send it from the flush only, and store the answer.
3. Ask for the place in the open path.

## Acceptance

- Page 5 read offline at 10:00 and page 20 read elsewhere at 11:00: after the phone is back online, both show page 20.
  The other way round, both show page 5.
- A downloaded book opened by its address shows the page last read on the other device, and the server keeps that
  page.
- With the server down it opens at the phone's own place in about two seconds at most.
- `npm run check` exits 0. Deploy step: the API, then the web app, the owner's.

## Outcome (2026-12-23)

Done. The commit ending in "(brief 68)". How it works now is in [pwa.md](../../wiki/pwa.md), "Which place wins".

- **The server keeps the later reading.** `PATCH /library/:id/progress` takes `readAt`. An older one changes nothing, and
  the answer is 200 with the place the server has. One in the future counts as now. Without it a write works as before.
- **The phone sends `readAt` with the offline flush only,** takes the place in the answer and reads the list again, so
  Home shows it.
- **A book whose file is in the browser asks for its place when it opens** and waits two seconds at most, the list of
  books included. A place that wasn't sent goes first. Then it opens at its own place, and nothing is sent before the
  first page turn.
- **Two more ways to the same mistake,** found on the way. A book opened again in the same visit used the place in
  memory without asking. And leaving the reader draws it once more, which sent the place again with the time of leaving.
  The reader now sends only for a book it has opened itself.
- **Changed against the brief:** the write in `routes/read.tsx` that remembers which of two converted copies was open
  does what it did, but waits until the book is open. It counts as read now, so a place on its way from the phone lost
  to it.
- Tests: `apps/api/test/reading-place.test.ts`, and `apps/web/e2e/reading-place.spec.ts`, which needs a running server.
- **Left open:** a phone whose clock is slow loses to a place that was read earlier elsewhere. While the phone's own place
  waits for a page turn, a resize of an EPUB counts as one, and so can the layout of an EPUB in continuous scrolling. A
  book that isn't downloaded still opens at the server's place and drops one that wasn't sent.
- **Deploy:** the API, then the web app, the owner's. A new page with an old API works as before this brief.
