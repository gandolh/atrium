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

## Outcome (2026-12-25)

Built in the commit whose subject ends in "(brief 97)". Web only, nothing new on the screen, and the server's rule is as
it was. The owner deploys the web app.

- **The change is one name.** `useProgressSync` takes `askedAt` as `openingAt` for every book. The check for one of a
  pair is gone, and so is the case "the server said where" of the line that counts an opening as a page turn: without a
  time to go with, only another version that was picked is left there.
- **Four cases in `reading-place.spec.ts` for a book without a converted copy.** A page turned elsewhere while the book
  opens stays, for a PDF and for an EPUB, which moves a little while it is laid out. A page turned right after the
  opening counts as read now with the phone's clock behind, which passed before too. And the price, below. The other
  three failed first.
- **The price is held by a case, and is smaller than the brief says.** With a phone clock behind the last reading, an
  opening alone leaves the book's last reading as it was, and the first page turn moves it. The brief says that the book
  then doesn't move up in Home. Nothing changes there: Home's order and its Continue row go by when the file was last
  asked for (`lastOpenedAt`), which no write of a place touches. The time of the last reading only settles which place
  wins, and which one of a pair opens.
- **Each rule was broken once in a scratch copy, and a case caught it:** a page turn that goes with the opening's time
  too (the page turned right after the opening, of a pair as well, and the price's page turn), and an opening that
  leaves its time out (the page turned elsewhere for both formats, and the price).
- **Stored places:** the same four invented books as in brief 96, kept by the code from before both briefs. After a walk
  of a fifth book their records in the browser and their rows on the server were the same, field by field.
- **The model** opens a book without a write, so no step of it changed: all fifteen configs gave the recorded result in a
  `run`, then `sync`.
- **Checks:** `reading-place.spec.ts` (35), `progress.replay.spec.ts` (15), `downloaded-document.spec.ts` (25) and
  `document-place.spec.ts` (47) pass whole with one worker, the last three unchanged. The full `npm run check` runs once for this run of briefs, after the last one that is built.
- **Not run:** a phone, and the image build.
