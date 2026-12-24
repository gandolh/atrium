# Brief 83: "More" in Discover adds books

**Depends on:** none.

**Builder:** Sonnet: one query becomes a list of pages.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the owner's answer of that day: "More" adds books instead of replacing them. Line numbers are
from that day.

## Context

"More" under the books in Discover puts the next 32 in the place of the ones you were looking at. The button stands at
the end of the list, so afterwards you are at the end of a page whose start you haven't seen.

`apps/web/src/routes/discover.tsx:67-72` writes the next page into the address, and `useCatalogSearch`
(`apps/web/src/discover/use-catalog.ts:9-15`) asks for that page alone. The button has the word "More" and the API its
`nextPage` (`apps/api/src/features/catalog/service.ts:58-65`), which is all a growing list needs.

## Decisions

All settled. None is open.

- **`useCatalogSearch` becomes an infinite query** of TanStack Query: its key is the search, the topic and the language,
  and `nextPage` is the next page's parameter. `keepPreviousData` stays, so a new search still fades the old books.
- **`page` leaves the address.** A number there can't say how many pages you had opened, and Back would then take books
  away one page at a time. An old link with `?page=3` opens the first page.
- **The pages stay fresh for the session (`staleTime: Infinity`).** The catalog changes once a week. Without it,
  returning to the tab would ask for every open page again.
- **A book that comes twice is shown once,** by its id. The order can change between two pages, when the monthly counts
  arrive.
- **The keyboard's focus stays on "More".** While it loads, the button is `aria-disabled` and ignores a second press.
  A `disabled` one would drop the focus.
- **The books stay as they are while more load.** Only a new search fades them, and only then does "Searching…" show.
- **When the next page can't be loaded, the books stay** and this stands above the button, which still says "More":
  "The server didn't answer. Try again."

## Files you OWN

- `apps/web/src/routes/discover.tsx`, `apps/web/src/discover/use-catalog.ts`, `discover-api.ts`
- `apps/web/src/router.tsx`: `page` in `discoverSearchSchema` (line 83)
- `apps/web/e2e/discover.spec.ts` (new)
- `corpus/wiki/discover.md`: one line on "More"

## Files you must NOT touch

- `apps/api/`, `packages/shared/`, `CatalogResultCard.tsx`, `apps/web/e2e/fixtures.ts`

## What to do

1. Write the browser test with three pages from a stub of its own. The one in `fixtures.ts` has a single page.
2. Change the query, then the page.
3. Try it against the real catalog: three times "More", then add a book from the first page and one from the last.

## Acceptance

- After "More", the 32 books from before stand where they were and 32 follow. The page hasn't scrolled.
- With the keyboard: Enter on "More" twice in a row, without looking for the button again. It goes away after the last
  page.
- A new search, topic or language starts with one page.
- With the second page failing, the first 32 books and the sentence are there, and "More" then loads them.
- "Popular on Project Gutenberg" stays the title after "More".
- A picture at 390 px and at 1280 px after two presses.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 83)". Needs the web deploy, the owner's.

- **As decided.** `e2e/discover.spec.ts` (7 tests, its own catalog stub) failed whole on the code before. It isn't in
  `npm run check`.
- **A search you had open a moment ago comes back with the pages it had,** while the query cache holds it. A new one
  starts with one page.
- **Against the real catalog,** from a scratch copy: three presses, 128 books, the first 32 in place, one book added
  from the first page and one from the last. The browser's cover requests to Gutenberg were blocked, so only the two
  books were asked for; the pictures show the drawn covers. They were looked at, at 390 and 1280 px.
