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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 102)". Web only. Nothing on the screen is new: which of the two files
opens is what changed. The owner deploys the web app.

- **Each cause was repaired alone, in `routes/read.tsx`, and a spec turned green with it.**
  1. The page asks for both books by id and compares their own times: "the copy, at its own page, after Home was loaded
     again", and "the one that was asked for, when the server doesn't say".
  2. and 3. Only this open reader's own choice counts as a switch, and the question is never answered from the cache:
     "the copy, at its own page". It needs both: with the second alone the old answer still opened the original.
  4. The copy's address replaces the original's once the copy is open: "the original, once it was chosen in the copy
     that Home opened", and "the copy, under its own address: a reload opens it again, and Back leads to Home".
- **While the server is asked, neither of the two is on the screen.** The copy that is still loaded from before would
  have been drawn for that moment and taken away again. The page shows "Fetching from your library…", as it does for any
  book. A spec holds that too.
- **A fault that went with it:** when the question failed and the original wasn't downloaded, no book opened at all. The
  one that was asked for opens now.
- **The question goes once.** A second try would hold the book back for a second or more, so after one failure the book
  that was asked for opens.
- **Each rule was broken once in a scratch copy, and a spec failed:** the failed question ignored, the offline one
  ignored, the loaded copy drawn while the server is asked, a new history entry in place of the replaced one, a switch
  that doesn't hold, and the earlier of the two opened.
- **One case of `reading-place.spec.ts` reaches the original another way.** "Has the page that was just read in the
  original, after the copy was read" came with brief 98, after this brief was filed. It opened the original by its
  address when the copy was read last, and that opens the copy now. A person gets to the original there with "Show
  original", so the case does that. What it expects is the same word for word. With the row's rule broken it still fails.
- **The Acceptance line about `reading-place.spec.ts:293-362`** means the cases for a pair that were there when the
  brief was filed. They pass unchanged: "opens where it was read last after its copy was open" (both), "goes on at its
  own page of a pair" and "gives way to a page that was turned on another device while it opened".
- **Without a network** a downloaded original opens itself in the time it took before. Median of ten openings each,
  before and after, on a busy machine: 102 and 105 ms offline, 140 and 118 ms when the server refuses, 2.45 and 2.40 s
  when it doesn't answer. By its address with a server that refuses, sixteen each: 531 and 520 ms.
- **Rows:** opening a pair on a scratch database of 82 rows changed two, the copy's own in `books` (when it was opened)
  and in `reading_progress`. The original's stayed, and so did those of a third book.
- **Left as it is:** the write that remembers which one was open has the phone's time. With a phone whose clock is behind
  the server's, "Show original" without a page turn counts as earlier than a page just read in the copy, and Home opens
  the copy again. The brief leaves that write alone.
- **Checks:** `converted-copy.spec.ts` passes whole (17), and so does the pair's case of `document-place.spec.ts`.
  `reading-place.spec.ts` ran whole with one worker: 52 of 54 passed. The changed case turned its page before the PDF
  was there. Its helper waits for the PDF now, and the case passed 5 times of 5. The other is "is still sent when its
  own write was refused and the one before went by the reader", a book without a pair. It compares times of the
  machine's clock, which stepped back every half minute that day. Repeated, its three cases failed 2 times of 18 on
  this code and 1 of 18 on the code from before. `check:fast` and `check:conventions` pass. The full `npm run check`
  runs once for briefs 102 to 105, after the last of them.
- **Not run:** a phone, and the image build.
