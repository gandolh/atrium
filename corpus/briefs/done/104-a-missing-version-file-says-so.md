# Brief 104: A document whose file is gone says so

**Depends on:** none.

**Builder:** Sonnet: one condition and two browser specs.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When the file of a document's version is gone from the server, the reader says that the download didn't finish and
blames the connection. A book in the same case has said "Its file isn't on the server." since brief 84. This gives the
document that sentence, and adds a test that brief 84 left out.

The API answers 404 with "Version file not found." or "Book file not found."
(`apps/api/src/features/library/routes.ts:164`). `isFileMissing` (`apps/web/src/lib/use-hydrate-book.ts:187-189`)
knows the second only, so the document falls to the general sentence (`apps/web/src/routes/read.tsx:330`). Read in the
code, not run.

## Decisions

All settled. None is open.

- **`isFileMissing` accepts both sentences.** The page then shows the one it has (`apps/web/src/routes/read.tsx:162`).
  A document isn't a converted copy, so no delete button comes with it (`:155`, `:164`).
- **`draw: no`,** because the sentence is the app's own for this case.
- **The missing test rides along:** `useCancelConvert` asks for the lists again before it ends
  (`apps/web/src/lib/use-library.ts:161-172`), and no test holds that. A spec counts the requests for the list between
  the delete's answer and the end of the question.
- **Stored data stays as it is:** nothing is written.

## Files you OWN

- `apps/web/src/lib/use-hydrate-book.ts`, `apps/web/e2e/open-document.spec.ts`, `apps/web/e2e/converted-copy.spec.ts`
- `.claude/skills/verify-reading-place/model.json`, through the sync command only

## Files you must NOT touch

- `apps/api`, `apps/web/src/lib/use-library.ts`

## What to do

1. Write a spec where the file request for a document is answered 404 with "Version file not found.": it must fail
   first.
2. Make the change.
3. Write the spec for the list, and see it fail with the refresh taken out of `useCancelConvert` in a scratch copy.
4. Run the model `verify-reading-place` with `check-models.mjs`, then sync it: `use-hydrate-book.ts` is covered.

## Acceptance

- Both specs pass, and each was seen to fail as described.
- A document whose file you moved away on a scratch server shows "Its file isn't on the server.", with a capture you
  looked at.
- "The download didn't finish" still shows when the connection drops.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 104)". Web only. The owner deploys the web app.

- **`isFileMissing` knows both sentences,** so a document whose file is gone says "Its file isn't on the server." A
  document isn't a converted copy, so there is no delete button.
- **Two specs in `open-document.spec.ts`.** With the server's 404 and "Version file not found." the first one failed on the
  code from before, where the page blamed the connection. It also opens the document once the file is back. The second
  drops the connection and expects "The download didn't finish." It passed before too: it holds the other side.
- **On a scratch server** the version's two files were moved away. The server answered 404 "Version file not found.", and
  the page showed the sentence with "Try again" and "Back to library". The picture was looked at. With the files back,
  "Try again" opened the document.
- **The missing test,** in `converted-copy.spec.ts`: after the delete's answer the list is asked for, and the question
  stays until that has come. With the list's refresh taken out of `useCancelConvert` in a scratch copy it failed: the
  list was asked for 0 times.
- **The model** `verify-reading-place`: all its configs gave the recorded result in a `run`, then `sync`. No step of it
  changed.
- **Checks:** `converted-copy.spec.ts` (18) passes whole. `open-document.spec.ts` ran whole: 8 of 9. The ninth, "a LaTeX
  project stays open, with its text, files and cursor, when a second load fails", counts 7 requests where it expects 6.
  It does so without this change too, 2 times of 2, and this brief touches nothing of that page. `check:fast` and
  `check:conventions` pass. The full `npm run check` runs once for briefs 102 to 105, after the last of them.
- **Not run:** a phone, and the image build.
