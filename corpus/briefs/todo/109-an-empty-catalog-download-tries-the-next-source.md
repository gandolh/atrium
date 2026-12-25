# Brief 109: An empty download from Project Gutenberg tries the next source

**Depends on:** none.

**Builder:** Sonnet: one condition, one answer and their tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When a source of Project Gutenberg sends an empty file, Discover says "Couldn't reach Project Gutenberg.", which is
wrong, and the second source is never asked. An empty file should count as that source failing.

`downloadEpub` (`apps/api/src/features/catalog/sources.service.ts:104-114`) goes on to the next source when one fails,
but `readCapped` (`:88-102`) returns an empty file as a good one. `importGutenbergBook`
(`apps/api/src/features/catalog/service.ts:96`) then answers it as a failed download, a 502, and the card in Discover
reads every 502 as "Couldn't reach" (`apps/web/src/discover/CatalogResultCard.tsx:67-70`). Read in the code, not run.

## Decisions

All settled. None is open.

- **An empty file is a failure of that source,** an error of its own beside `OverCapError`, so the next source is
  tried. In most cases the book is then simply added.
- **When every source sent an empty file, the API answers 422 with "This file is empty."** The sentence is the
  upload's own (`apps/api/src/features/library/routes.ts:93`), and the route already has a 422
  (`apps/api/src/features/catalog/routes.ts:39`). The card then says "Import failed." with "Retry", which it says
  today for every failure that isn't a 502.
- **`draw: no`:** both sentences are there today.
- **When the sources fail in different ways,** the answer is today's.
- **Stored data stays as it is:** an empty file leaves no row and no file, as today.

## Files you OWN

- `apps/api/src/features/catalog/sources.service.ts`, `apps/api/src/features/catalog/service.ts`,
  `apps/api/src/features/catalog/routes.ts`
- `apps/api/test/catalog-routes.test.ts`, `corpus/wiki/discover.md` ("Sources" and "Adding a book")

## Files you must NOT touch

- `apps/web`, `apps/api/src/features/library/`

## What to do

1. Write two tests with the fake fetch the file has: the first source empty and the second good, then both empty. See
   them fail.
2. Make the change and the wiki lines.

## Acceptance

- With an empty first source the book is added from the second, and with two empty ones the answer is 422 "This file
  is empty." and no row, file or cover is left.
- "says Gutenberg could not be reached when no source answers" (`apps/api/test/catalog-routes.test.ts:131`) passes
  unchanged.
- On a scratch server whose two sources are a local one that sends empty files, the card in Discover says "Import
  failed.", with a capture you looked at.
- `npm run check` exits 0.
