# Brief 102: Home opens the format you read last

**Depends on:** none.

**Builder:** Opus: four causes in one flow, and it writes a place.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A book with a converted copy should open in the format you read last. Today Home opens the original, at its own older
page, also when you have just read on in the copy. Seen in a browser by the builder of brief 87: original to page 3,
two pages on in the EPUB, Home, open, and the original is there at page 3.

`corpus/wiki/conversion.md:22-24` promises the opposite. Four causes, all in `apps/web/src/routes/read.tsx`, read in
the code:

1. The list gives the original's row the later of the two times (`apps/api/src/features/library/service.ts:147-158`),
   so the copy is never newer than it (`isNewer`, `:42-46` and `:80`).
2. A copy still loaded from before Home counts as "the reader has just switched" (`:79`).
3. The copy's own row can come from the query cache, with an old time (`:63-67`).
4. When the copy does open, the address stays the original's. "Show original"
   (`apps/web/src/reader/chrome/ConvertControl.tsx:24-26`) then goes to the address it is already at, and nothing
   happens.

## Decisions

All settled. None is open.

- **The page asks the server for both books by id, each with its own place,** in one question that isn't answered from
  the cache, and compares those two. The list only says that there is a pair. Rejected: changing the list, because its
  row is right for what Home shows.
- **If the question fails or there is no network, the book you asked for opens,** as today.
- **"Just switched" means that this open reader had settled on the other one,** not that the other one is still
  loaded. So a switch in the reader always holds, and Home always compares.
- **When the copy opens, its address replaces the original's.** Then "Show original" works, Back leads to Home, and a
  reload opens the same book.
- **`draw: no`:** nothing on the screen is new. Which file opens changes to what the app's own page says.
- **Stored data stays as it is:** the write that remembers which one was open (`:95-114`) isn't changed.

## Files you OWN

- `apps/web/src/routes/read.tsx`, and a new module beside the hooks in `apps/web/src/lib/` if the choice is clearer
  there
- `apps/web/e2e/converted-copy.spec.ts`, `corpus/wiki/conversion.md` (the lines about which one opens)

## Files you must NOT touch

- `apps/api/src/features/library/service.ts`, `apps/web/src/lib/use-progress-sync.ts`,
  `apps/web/src/lib/offline-store.ts`

## What to do

1. Write the specs first and see them fail: original to page 3, switch, two pages, Home, open: the copy, at its page.
   The same after a reload of Home. Then "Show original", Home, open: the original.
2. Take the fake out of `openCopyFromHome` (`apps/web/e2e/converted-copy.spec.ts:119-133`): it rewrites the list so
   that the copy looks newer, and isn't needed any more.
3. Make the change, one cause at a time, and name the spec each one turns green.
4. Bring the wiki lines up to date.

## Acceptance

- The three new specs pass, and `openCopyFromHome` no longer touches the list.
- The cases for a pair in `apps/web/e2e/reading-place.spec.ts:293-362` pass unchanged.
- Without a network a downloaded original opens itself, in no more time than today.
- On a throwaway database, opening a pair changes no row but the two of that pair.
- `npm run check` exits 0.
