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
