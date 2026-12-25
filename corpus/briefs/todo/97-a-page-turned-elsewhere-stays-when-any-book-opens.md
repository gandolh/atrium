# Brief 97: A page turned on another device stays when you open the book

**Depends on:** 96 (same files).

**Builder:** Opus: it decides which device's page is kept.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A second after a book opens, the reader sends the place it opened at. If a page was turned on another device in that
second, the opening replaces it. Brief 87 repaired this for a book with a converted copy only. This does the same for
every book.

`apps/web/src/lib/use-progress-sync.ts:147-148` keeps the time the server was asked (`askedAt`) only for one of a
pair. For any other book `openingAt` is null, so `:224` counts the opening itself as a page turn, and it goes without
a time, which the server takes as read now. Read in the code, not run.

## Decisions

All settled. None is open.

- **`openingAt` is `askedAt` for every book.** The opening then goes with that time, and the server refuses it when
  another device has written since. `askedAt` is null when the book opened at the phone's own place
  (`apps/web/src/lib/use-hydrate-book.ts:395`), and that case stays as it is.
- **The first page turn counts as read now,** as today.
- **A known price, the same as for a pair today:** with a phone clock that is behind the last reading, an opening
  alone no longer moves the book up in Home. The first page turn does.
- **Stored data stays as it is:** the server's rule isn't changed, only the time one write carries.

## Files you OWN

- `apps/web/src/lib/use-progress-sync.ts` (the line, and the comment at `:129-133`)
- `apps/web/e2e/reading-place.spec.ts`
- `corpus/wiki/pwa.md`, "Which place wins": the points at `:77-79` and `:97-100`
- `.claude/skills/verify-reading-place/model.json`, through the sync command only

## Files you must NOT touch

- `apps/web/src/routes/read.tsx`, `apps/api`

## What to do

1. Copy the two cases for a pair (`apps/web/e2e/reading-place.spec.ts:329-362`) for a book without a converted copy.
   The one with the page turned elsewhere must fail first.
2. Make the change, then the comment and the wiki lines in place.
3. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- Both new cases pass, and the one about the other device was seen to fail on the old code.
- The two cases for a pair pass unchanged, and so does `apps/web/e2e/downloaded-document.spec.ts`.
- On a throwaway database, opening one book leaves the other books' rows as they were.
- The model run holds, and `npm run check` exits 0.
