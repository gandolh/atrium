# Brief 113: The raw HTML parser moves to 9.2.2

**Depends on:** none.

**Builder:** Sonnet: one lockfile change and two builds.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

The docs site can drop text without a word. `package.json` forces `parse5` 8 for every package, and `hast-util-raw` is
locked at 9.1.0, which was written for `parse5` 7. With that pair a raw HTML block in a Markdown file that ends in
text loses the text. Version 9.2.2 asks for `parse5` 8 itself and reads the same input right.

No tracked Markdown file here has such a block today, so nothing is wrong on the site. It would show the first time
someone writes one.

## Decisions

All settled. None is open.

- **`npm update hast-util-raw`,** nothing else: no other package moves, and no override is added or removed.
- **Search the corpus for `hast-util-raw` and `parse5` first.** If a decision there pins either one, stop and say so.

## Files you OWN

- `package-lock.json`

## Files you must NOT touch

- `package.json`, unless the update can't be made without it; then stop and say why.

## What to do

1. Read what the corpus says about the two packages.
2. `npm update hast-util-raw`. The lockfile's diff names `hast-util-raw` and nothing that isn't pulled in by it.
3. Build the docs site before and after from a clean cache and compare the built pages: they read the same.

## Acceptance

- `npm ls hast-util-raw` shows 9.2.2 and exits 0.
- A scratch Markdown file with `<div>y` built through the site's own pipeline keeps the `y`. The file isn't committed.
- The built pages are the same before and after, apart from hashed file names.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 113)". The lockfile only. The owner deploys the docs site, and nothing on
it changes to the eye.

- **Nothing in the corpus pins either package.** `parse5` 8 is forced since 2026-12-22 because of a security notice, and
  9.2.2 asks for `parse5` 8 itself.
- **`npm update hast-util-raw`** changed one entry of the lockfile, from 9.1.0 to 9.2.2. No other package moved.
  `npm ls hast-util-raw` shows 9.2.2 and exits 0.
- **A scratch page that ends in `<div>y`,** built through the site's own pipeline: with 9.1.0 the built page has an empty
  `<div>`, with 9.2.2 the `y` is there, and in the search too. The page isn't committed.
- **The built pages before and after differ in one thing besides the hashed names:** 9.1.0 left a run of empty lines in
  front of every table in the HTML, and 9.2.2 leaves none. With empty lines folded, all 50 pages, the search index and the
  site map are equal. A browser shows empty lines between two blocks as nothing. Both builds started from a clean cache.
- **Checks:** `check:fast` and `check:conventions`. The full `npm run check` runs once for the briefs 111, 113 and 112,
  and its result is in brief 112's outcome.
