# Brief 13: Discover searches its own copy of the Gutenberg catalog

**Depends on:** nothing.

**Builder:** Opus (a data import, a search index, an upstream change).

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-11-29 the owner reported that `/atrium/discover` doesn't work: it shows "Couldn't reach Project Gutenberg".

The controller checked the live box the same day:

- **Gutendex refuses the box.** Every catalog request since the API container started (2026-11-28 15:03) ended in
  `Gutendex responded 403` and a 502 to the page: 14 failures, 0 successes. A request from inside the container gets the
  same 403 with Cloudflare's "Just a moment..." challenge page, with a browser user agent too, so it isn't our user
  agent. From the laptop, gutendex.com didn't answer in 25 s.
- **gutenberg.org was down for maintenance** that day ("Temporarily Down for Maintenance", 503), from the box and from
  the laptop.
- **The PGLAF mirror worked from the box.** `https://gutenberg.pglaf.org/cache/epub/feeds/` served the catalog CSV
  (`pg_catalog.csv.gz`, 5.6 MB), the RDF tarball (`rdf-files.tar.bz2`, 127 MB) and the EPUBs
  (`/cache/epub/98/pg98-images-3.epub`, 200).

Discover depends on one community instance (`apps/api/src/features/catalog/gutendex.service.ts`, `GUTENDEX_BASE_URL`)
that now blocks servers. The catalog it wraps is public and small enough to keep.

## Decisions

All settled. None of them is open.

- **Atrium keeps its own copy of the catalog**: Project Gutenberg's `pg_catalog.csv.gz`, imported into SQLite with an
  FTS5 index over title, authors, subjects and bookshelves. Put it in its own file in `DATA_DIR` (`catalog.db`), not in
  `library.db`, so it can be dropped and rebuilt without touching anyone's library.
- **Refresh:** at server start when the copy is older than 7 days, then weekly. A failed refresh keeps the old copy and
  logs one line. The import builds a new file and swaps it in, so a search never sees half a catalog.
- **Popular** needs download counts, which the CSV doesn't have. They come from `rdf-files.tar.bz2`, streamed and
  parsed for each book's `pgterms:downloads` only, never written to disk, and refreshed every 30 days. Until the first
  count import finishes, Popular sorts by newest.
- **Sources in order:** the PGLAF mirror first, then `www.gutenberg.org`, for the feeds and the EPUBs. EPUB and cover
  URLs are built from the book id (`/cache/epub/<id>/pg<id>-images-3.epub` and the cover file beside it), no longer
  taken from Gutendex's `formats` map.
- **The wire contract doesn't change** (`packages/shared/src/catalog.ts`): search, topic, languages, page and sort work
  as today, so the web page changes only its error copy. "Couldn't reach Project Gutenberg" now appears only when
  adding a book fails, since search no longer leaves the box.
- **Gutendex goes:** its client, `GUTENDEX_BASE_URL` and the in-memory TTL cache, which a local index makes pointless.
- **The box's budget:** the catalog file is about 30-60 MB on disk (measure it), and the weekly import must stream. It
  never holds the whole CSV or the tarball in memory.

## Files you OWN

- `apps/api/src/features/catalog/` (a new catalog store, the import and its timer, the download), `apps/api/src/config.ts`
  for the paths and source URLs, with tests on a small fixture CSV and a small fixture tar
- `apps/web/src/routes/discover.tsx`, for the error copy only
- `corpus/` pages for this brief: the outcome, `log.md`, the wiki page on Discover, a `decisions.md` line (Gutendex
  replaced by a local catalog, and why)

## Files you must NOT touch

- `library.db`'s schema, the library and reader features, `packages/shared/src/catalog.ts`'s shapes.

## Steps

1. The import from a fixture CSV into a fresh `catalog.db`, the FTS search and its tests (search, topic, language, page,
   both sorts).
2. The download counts from a fixture tar, streamed.
3. The refresh at start and on a timer, the swap, the failure path.
4. The download from the mirror with the fallback.
5. A real import on the laptop from the mirror: time, peak RSS and file size, into the outcome.
6. Remove Gutendex.

## Acceptance

- [ ] The tests pass on the fixtures, including the failure path that keeps the old copy.
- [ ] On the laptop, a real import finishes, and its time, peak RSS and file size are in the outcome. A search for
      "dickens" returns Dickens; Popular on the landing (English) starts with well-known books.
- [ ] Adding a book from Discover stores a real EPUB from the mirror.
- [ ] No code mentions Gutendex any more (`grep -ri gutendex apps packages` is empty).
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout. The first start imports the catalog, so Discover's first search
  can take a minute.

## Owner decisions

- Reported 2026-11-29 (owner): Discover shows "Couldn't reach Project Gutenberg". Keeping a local catalog, the mirror
  order and the refresh times are the controller's calls, from the checks above.
