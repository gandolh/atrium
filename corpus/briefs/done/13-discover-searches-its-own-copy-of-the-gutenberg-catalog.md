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

## Outcome

Built 2026-11-30 by a brief builder in a cloud Linux container (not the laptop), resumed once after a usage limit.
No board calls: brief-board isn't reachable from that machine.

- **The catalog copy** (`apps/api/src/features/catalog/`, D64, [wiki/discover.md](../../wiki/discover.md)).
  `store.ts` holds the SQL: `catalog.db` in `DATA_DIR` (`CATALOG_DB_PATH`), books, a language table, a contentless
  FTS5 index (title, authors, subjects, bookshelves, diacritics folded) and a schema version. `catalog-csv.ts` streams
  the gzipped CSV through an incremental RFC 4180 reader into batches of 500. `download-counts.ts` streams the RDF
  tarball: `unbzip2-stream` 1.4.3 (pure JS, the one new dependency, wrapped in a Transform because `pipeline` stalls
  on its old-style stream), a small tar walker, and `<pgterms:downloads>` per file; a cut stream fails.
  `refresh.service.ts` opens the copy at start, imports it when missing or a week old and the counts when missing or
  30 days old, checks hourly, writes `catalog.db.importing` and renames it into place, carries counts into a new copy,
  and on failure deletes the partial file, keeps the old copy and logs one warn line naming each source's reason.
  `sources.service.ts` tries the PGLAF mirror, then gutenberg.org (`GUTENBERG_SOURCES` overrides), for the feeds and
  `pg<id>-images-3.epub`; the cover is `pg<id>.cover.medium.jpg` on the first source.
- **Routes.** `GET /catalog/gutenberg` answers from the copy, or 503 until the first import; the shapes in
  `packages/shared/src/catalog.ts` are unchanged. `POST /library/import`: 404 for an id the copy lacks, 422 for a
  non-text or an EPUB no source has, 413 over the cap, 502 "Couldn't reach Project Gutenberg to download the EPUB"
  otherwise. Each source gets 60 s for an EPUB (was 30 s for the one URL). The two import log lines carry the
  seconds, the file's size and the process's peak RSS, so the box's first start reports its own numbers.
- **Web.** The search error state reads "Couldn't search the catalog" and says the copy may still be importing; the
  card says "Couldn't reach Project Gutenberg." on a 502 when adding a book, and "Import failed." otherwise.
- **Gutendex removed:** the client, its TTL cache, `GUTENDEX_BASE_URL`, and every mention in `apps` and `packages`
  (comments, the docs' API table, the library-flow diagram's node now reads "Gutenberg").
- **Tests** (`node:test`, `apps/api/test/`): `catalog-search` (the CSV reader cut at every chunk size, creator names,
  refusals; search, prefix words, topic, languages, the wire shape, both id sorts, Popular newest then by downloads,
  paging), `catalog-counts` (the fixture tarball in 64-byte chunks, a cut tarball, non-bzip2 bytes, the tar walker),
  `catalog-refresh` (the swap, counts carried over, the fallback, the failure path that keeps the old copy and leaves
  no partial file, the one-line log, the 7 and 30 day ages, the hourly timer, an unreadable copy replaced) and
  `catalog-routes` (503 then results with no outbound request, Popular, a stored EPUB, the fallback, the 502, 404 and
  422s). Fixtures: `test/fixtures/catalog/pg_catalog.csv` (13 real rows) and `rdf-files.tar.bz2` (nine RDF files,
  pax headers, a README). `upload-cleanup.test.ts` now stubs the mirror's EPUB URL; `test/setup.ts` checks
  `CATALOG_DB_PATH` is in the scratch folder.

### The real import (step 5)

Run in the cloud container, not the laptop. `curl -r 0-100` on the CSV answered 206 from the mirror and 503 from
gutenberg.org (twice, 16:38 and 23:20 UTC); the mirror came through this machine's proxy at about 5 to 16 KB/s, and
the proxy closed every long transfer after 2 to 4 minutes.

- **Straight from the mirror** through the API's code (`refreshCatalog()`, `NODE_USE_ENV_PROXY=1`): it failed twice,
  after 243 s and 125 s, with `gutenberg.pglaf.org: terminated: other side closed; www.gutenberg.org: HTTP 503`. The
  failure path did its job: no partial file left, nothing swapped in. Peak RSS 149 and 132 MB.
- **The same feed, whole:** `pg_catalog.csv.gz` (5,602,458 bytes) fetched with resumed `curl`, served from a local
  HTTP server, imported by the built API (`dist/`, plain `node`) through `refreshCatalog()`:
  **79,769 books in 2.78 s, process peak RSS 158 MB (96 MB before the import), `catalog.db` 25.8 MB.** The event
  loop's longest stall was 223 ms (the index merge, `ANALYZE` and `VACUUM` at the end). A search for "dickens"
  (English) answers 187 books by or about Dickens (`The Mudfog papers` / Dickens, Charles first, newest first since
  there are no counts); the English landing is 63,347 books, about 46 ms a page.
- **Download counts: not verified.** `rdf-files.tar.bz2` is 126,928,584 bytes; at this machine's speed it needed
  hours and the proxy cut every connection. The first 6.4 MB (5%) parsed with the API's tar walker and RDF reader:
  4,557 files, every one with a count, the highest Pride and Prejudice (208,430), Alice's Adventures in Wonderland
  (121,623), Shakespeare's Complete Works (76,146), Jane Eyre (57,519) and The Count of Monte Cristo (53,145). Run
  over that slice, the reader decoded about 13 MB/s of output (about 94 MB from 6.4 MB) at a 193 MB process peak and
  refused the cut stream. The whole tarball is about 1.9 GB unpacked, so a count import costs roughly 2.5 minutes of
  CPU a month on the main thread, holding the event loop about 0.1 s a block and up to about 1 s at the end of the
  stream; setting 80,000 counts in one transaction took 0.4 s.
- **A real EPUB from the mirror:** `POST /library/import { gutenbergId: 2 }` on a scratch app, with the copy above,
  stored `pg2-images-3.epub` (241,439 bytes, a zip whose first entry is `mimetype` `application/epub+zip`) in 18.3 s,
  title and author read from the EPUB. Two earlier tries stalled on the proxy and answered the 502 as designed. The
  mirror serves covers at the URL the mapper builds (`pg2.cover.medium.jpg`, `pg98.cover.medium.jpg`: 200 image/jpeg).

### Acceptance

- Met: the tests pass on the fixtures, the failure path that keeps the old copy included.
- Partly met: the real feed imports (time, peak RSS and size above) and "dickens" returns Dickens. Not verified here:
  the import straight from the mirror (the proxy closed the transfer) and Popular with real counts (the tarball would
  not download). The box's first start is the real run; see Owner steps.
- Met: adding book 2 stored a real EPUB from the mirror.
- Met: `grep -ri gutendex apps packages` is empty.
- Not met on this machine: `npm run check` exits 1. Typecheck, lint, format and conventions pass, and every API test
  passes except three LaTeX files (`cache-validators`, `latex-compile`, `publish-positions`) whose typesetting worker
  cannot load `src/config.js` under Node 22.23 here (the repo asks for Node 24). The same failure was recorded in the
  build container on 2026-11-26, and `latex-compile.test.ts` fails the same way with the base commit's `test/setup.ts`.
  `bash corpus/lint.sh` passes.

### Deviations

- `apps/web/src/discover/CatalogResultCard.tsx`: the 502 copy when adding a book ("Couldn't reach Project
  Gutenberg."), so the sentence appears only there, as the brief's Decisions say; outside the Files you OWN.
- Comments only, for the grep: `apps/web/src/discover/use-catalog.ts`, `catalog-filters.ts`,
  `apps/api/src/features/lookup/lookup-http.ts`, `packages/shared/src/catalog.ts` (no shape changed), and the docs
  site's API table and diagram.
- `apps/api/package.json` gains `unbzip2-stream` 1.4.3 and `@types/unbzip2-stream` 1.4.3 (installed with npm 11 so
  the lockfile only adds them). Node has no bzip2 and the image has no `bzip2` binary.
- The EPUB timeout went from 30 s to 60 s a source, and the import log lines gained their cost (two small commits
  after the first two).

### Owner steps

1. `node cli.ts atrium all` from the vps-deploy checkout. The first start imports the catalog in the background:
   until it is in, Discover says "Couldn't search the catalog"; Popular sorts by newest until the counts are in.
2. On the box, `docker logs $(docker ps -qf name=atrium-api) 2>&1 | grep -i gutenberg` shows
   `imported the Project Gutenberg catalog` with `books`, `seconds`, `fileMb` and `processPeakRssMb`, then
   `imported Project Gutenberg download counts` with `books`, `seconds` and `processPeakRssMb`: the numbers this
   machine could not take. A `Gutenberg ... failed` warn line names each source's reason instead.
3. At `/atrium/discover`, search "dickens", then clear the search: once the counts line is in the log, the English
   landing should open on Pride and Prejudice, Alice in Wonderland, Shakespeare and the like.

Commits: 42c4166, d166811, 31c14f9, 43a4eba, and the closeout
Checks run: `npm run check` (exit 1: three LaTeX worker test files, Node 22 on this machine; every other step and test
passes; run with `VITE_API_URL` from `.env.example` since the machine has no `.env`), the catalog, upload-cleanup and
route-schemas API tests, `bash corpus/lint.sh`
Checks skipped: the import straight from the mirror and the download counts on real data (this machine's proxy closes
long transfers); a browser check of /discover (a copy-only web change)
Owner steps: `node cli.ts atrium all` from the vps-deploy checkout, then steps 2 and 3 above
