---
summary: How Discover works since 2026-11-30 (D64) — Atrium's own copy of the Project Gutenberg catalog (catalog.db, FTS5) built from the PGLAF mirror's feeds, what q/topic/languages/sort/page mean on it, the weekly refresh with its file swap and failure path, the monthly download counts for Popular, the mirror-then-gutenberg.org source order, and adding a book. Read before touching features/catalog or /discover.
updated: 2026-12-26
---

# Discover

`/discover` browses Project Gutenberg and adds a book's EPUB to the library. Until 2026-11-30 the API
proxied the community Gutendex instance; Gutendex began answering the box with a Cloudflare challenge
(403 on every request), so the API now keeps its own copy of Gutenberg's catalog and searches that
(D64). The wire contract ([catalog.ts](../../packages/shared/src/catalog.ts)) did not change.

Code: [`apps/api/src/features/catalog/`](../../apps/api/src/features/catalog/), the page
[`routes/discover.tsx`](../../apps/web/src/routes/discover.tsx) and
[`discover/`](../../apps/web/src/discover/).

## The catalog copy

`catalog.db` in `DATA_DIR` (`CATALOG_DB_PATH` in `config.ts`), a SQLite file of its own beside
`library.db`, so it can be deleted and rebuilt without touching a library. Deleting it is safe: the next
start imports a new one.

- `books`: id, type (`Text` for a book; `Sound`, `Image`, `Dataset` have no EPUB), issued, title,
  authors, subjects, languages (JSON arrays), downloads.
- `book_languages`: one row per book and language, for the language filter.
- `books_fts`: a contentless FTS5 index over title, authors, subjects and bookshelves
  (`unicode61`, diacritics folded). Bookshelves are searchable through `topic` but never sent.
- `meta`: the schema version, `imported_at`, `counts_imported_at`. A copy of another schema version
  is not opened; the start imports a new one.

From the CSV ([catalog-csv.ts](../../apps/api/src/features/catalog/catalog-csv.ts)): a title's two
lines become `Title: Subtitle`; authors are the creators only, without dates (`Dickens, Charles`), as
Gutenberg's pages list them, so `[Illustrator]`, `[Editor]` and `[Translator]` entries drop out; lists
split on `;`.

## Search

[service.ts](../../apps/api/src/features/catalog/service.ts) and
[store.ts](../../apps/api/src/features/catalog/store.ts). Thirty-two results a page, `count` the total,
`nextPage` until the last page.
On the page, **More** adds the next page under the books already there (2026-12-24); the address holds no page.

| Param | Meaning |
|---|---|
| `q` | Every word must start a word of the title or of a creator's name (`dick` finds Dickens). Words are runs of letters and digits; each goes to FTS5 as a quoted prefix, so nothing a person types is FTS syntax. A `q` with no word matches nothing. |
| `topic` | The words in order in a subject or a bookshelf, the last one a prefix (`Children` matches `Children's Literature`). |
| `languages` | Comma-separated codes; a book in any of them matches. |
| `sort` | `popular` (the default): most downloads first, then by id; **newest first until the first count import has finished**. `ascending` / `descending`: by Gutenberg id. |

`GET /catalog/gutenberg` answers **503** "Atrium is still importing the Project Gutenberg catalog" until a
copy exists, and never leaves the server. The page's error state says the catalog may still be importing;
"Couldn't reach Project Gutenberg" appears only when adding a book gets a 502.

## Refresh

[refresh.service.ts](../../apps/api/src/features/catalog/refresh.service.ts), started by `server.ts` after
`listen` and stopped in the shutdown.

- **At start** the copy on disk is opened, so search works at once. It is imported when missing or older
  than **7 days**; the counts when missing or older than **30 days**.
- **Then an hourly check** of the same two ages: a weekly copy, monthly counts, and a failed refresh tried
  again an hour later.
- **The swap.** An import writes `catalog.db.importing`, renames it over `catalog.db` and only then opens
  it; the old handle is closed after. A search reads the old copy or the new one, never half. The counts
  are set in one transaction, and a new copy takes the old copy's counts over.
- **Failure** keeps the old copy, deletes the partial file and logs one warn line naming each source's
  reason (`no Gutenberg source served ...: gutenberg.pglaf.org: ...; www.gutenberg.org: HTTP 503`).
- Refreshes run one at a time. The shutdown aborts one in flight.
- **`CATALOG_REFRESH=off`** (2026-12-26) is for a test server: the copy on disk is opened, nothing is fetched or
  written, at the start or later, and one log line says so. Without a copy, search stays at its 503. Unset, empty or
  `on` is the above, and any other value stops the start.

**Streaming.** The CSV (5.6 MB gzipped, 79,769 books on 2026-11-30) is gunzipped, parsed and written in
batches of 500. The counts come from `rdf-files.tar.bz2` (127 MB; about 1.9 GB unpacked): bunzipped in
JavaScript (`unbzip2-stream`, wrapped in a Transform), walked as a tar, and only each RDF file's
`<pgterms:downloads>` kept, one number a book; nothing is written to disk. A stream cut short is a
failure, never a short list.

**Costs, measured 2026-11-30** ([brief 13's outcome](../briefs/done/13-discover-searches-its-own-copy-of-the-gutenberg-catalog.md) has the details): the import takes about 3 s of
CPU, a 158 MB process peak and a 25.8 MB file; its last step (index merge, `ANALYZE`, `VACUUM`) holds the
event loop about 0.2 s. The bzip2 decode runs on the main thread at about 13 MB/s of output, so a count
import costs roughly 2.5 minutes of CPU a month, with the loop held up to about 0.1 s per block and about
1 s at the end of the stream; setting 80,000 counts holds it about 0.4 s.

## Sources

[sources.service.ts](../../apps/api/src/features/catalog/sources.service.ts). Every file is tried on each
source in `GUTENBERG_SOURCES` order, the **PGLAF mirror** (`https://gutenberg.pglaf.org/`) then
**gutenberg.org**, and the whole attempt counts: a download cut halfway moves on to the next source, and so
does an EPUB with no bytes in it (2026-12-26).
`GUTENBERG_SOURCES` (optional) replaces the list. Paths come from the book id:

- feeds: `cache/epub/feeds/pg_catalog.csv.gz`, `cache/epub/feeds/rdf-files.tar.bz2`
- EPUB: `cache/epub/<id>/pg<id>-images-3.epub` (a minute a source)
- cover: `cache/epub/<id>/pg<id>.cover.medium.jpg` on the first source, loaded by the browser; a missing
  cover falls back to the typographic tile.

## Adding a book

`POST /library/import { gutenbergId }`: the copy says whether the book exists (404) and is a text (422);
the EPUB comes from the first source that serves it under the upload cap (413 over it; 422 when every
source answers 404, or when every source sends an empty file, "This file is empty."; 502 "Couldn't reach
Project Gutenberg to download the EPUB" otherwise, also when they fail in different ways), then runs the
upload pipeline. The card says "Couldn't reach Project Gutenberg." for the 502 and "Import failed." for the others. Without a copy yet, the download alone decides.
