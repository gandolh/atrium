import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";
import { kindForFormat, type CatalogSearchParams, type CatalogSearchResponse } from "@ebook-reader/shared";
import { LIBRARY_FILES_DIR, MAX_UPLOAD_BYTES, THUMBNAILS_DIR } from "../../config.js";
import { coverPathFor, filePathFor } from "../../lib/paths.js";
import { extractMeta } from "../library/index.js";
import { insertBook } from "../../db/library-store.js";
import type { NewBookRow } from "../../db/library-types.js";
import { toCatalogBook } from "./mapper.js";
import { liveCatalog } from "./refresh.service.js";
import { OverCapError, SourcesFailedError, downloadEpub, type SourceOptions } from "./sources.service.js";
import type { CatalogOrder, CatalogStore } from "./store.js";

/**
 * Catalog rules: the search over Atrium's own copy of the Gutenberg catalog,
 * and the import that turns a Gutenberg book into an ordinary library row.
 *
 * The import deliberately runs the **same** extract→store pipeline the upload
 * route uses. A catalog book is not a special kind of book — it is a book with
 * `source: 'gutenberg'` and an upstream id recorded, so the /discover UI can
 * badge it as already in the library. Everything downstream (the reader, the
 * grid, convert, offline) treats it exactly like an upload, and that is the
 * point.
 */

/** Results a page, as the catalog has always paged them. */
const PAGE_SIZE = 32;

export type SearchResult = { ok: true; data: CatalogSearchResponse } | { ok: false; reason: "NOT_READY" };

export type ImportResult =
  | { ok: true; row: NewBookRow }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NO_EPUB" }
  | { ok: false; reason: "TOO_LARGE" }
  | { ok: false; reason: "DOWNLOAD_FAILED"; cause: unknown };

/** The words of a query, as the search index splits them: runs of letters and digits, in any script. */
const words = (text: string | undefined) => text?.match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The order a `sort` asks for. Popular is the most downloaded first; until
 * the first count import has finished there are no counts to sort by, so it
 * shows the newest books instead.
 */
function orderFor(sort: CatalogSearchParams["sort"], store: CatalogStore): CatalogOrder {
  switch (sort) {
    case "ascending":
      return "oldest";
    case "descending":
      return "newest";
    case "popular":
    case undefined:
      return store.countsImportedAt() === null ? "newest" : "downloads";
  }
}

/**
 * Search the copy: `q` matches the starts of words in titles and authors'
 * names, `topic` a phrase in subjects and bookshelves, `languages` any of a
 * comma-separated list. `NOT_READY` until the first import has finished.
 */
export function searchCatalog(params: CatalogSearchParams, store = liveCatalog()): SearchResult {
  if (store === null) return { ok: false, reason: "NOT_READY" };
  const page = params.page ?? 1;
  const query = words(params.q);
  // A query with no word in it matches nothing, rather than everything.
  if (params.q !== undefined && query.length === 0) {
    return { ok: true, data: { results: [], count: 0, nextPage: null } };
  }
  const { rows, count } = store.search({
    words: query,
    topic: words(params.topic),
    languages: (params.languages ?? "")
      .split(",")
      .map((code) => code.trim().toLowerCase())
      .filter((code) => code !== ""),
    order: orderFor(params.sort, store),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return {
    ok: true,
    data: {
      results: rows.map(toCatalogBook),
      count,
      nextPage: page * PAGE_SIZE < count ? page + 1 : null,
    },
  };
}

/**
 * Download and store one Gutenberg book, returning the inserted row.
 *
 * The copy says whether the book exists and has an EPUB; without a copy (the
 * first import still running) the download decides. Four outcomes are
 * ordinary answers rather than bugs: no such book, no EPUB edition, an EPUB
 * over the upload cap, and no source that serves it. The caller maps each to
 * its status code.
 */
export async function importGutenbergBook(
  gutenbergId: number,
  log: FastifyBaseLogger,
  options: SourceOptions = {},
): Promise<ImportResult> {
  const store = liveCatalog();
  const book = store?.get(gutenbergId);
  if (store !== null && book === undefined) return { ok: false, reason: "NOT_FOUND" };
  if (book !== undefined && book.type !== "Text") return { ok: false, reason: "NO_EPUB" };
  const title = book?.title ?? `Project Gutenberg #${gutenbergId}`;

  // 1. Download the EPUB from the first source that serves it, size-capped at
  //    the upload limit so memory stays bounded.
  let bytes: Buffer;
  try {
    bytes = await downloadEpub(gutenbergId, MAX_UPLOAD_BYTES, options);
  } catch (cause) {
    if (cause instanceof OverCapError) return { ok: false, reason: "TOO_LARGE" };
    if (cause instanceof SourcesFailedError && cause.notFound) {
      return { ok: false, reason: book === undefined ? "NOT_FOUND" : "NO_EPUB" };
    }
    return { ok: false, reason: "DOWNLOAD_FAILED", cause };
  }

  // 2. Run the EXISTING extract→store pipeline (mirrors the upload route).
  const id = randomUUID();
  const format = "epub" as const;
  await mkdir(LIBRARY_FILES_DIR, { recursive: true });
  // Derived location, not stored — same as the upload route (D39).
  // The bytes are already in memory, so the final name is written directly:
  // there is no stream to abort halfway. A failure between this write and the
  // insert (a full disk, a throwing insert) still removes the file and the
  // cover, so no file outlives an import that produced no row.
  const filePath = filePathFor(id, format);
  try {
    await writeFile(filePath, bytes);

    let meta;
    try {
      meta = await extractMeta(bytes, format, `${title}.epub`);
      if (meta.cover) {
        await mkdir(THUMBNAILS_DIR, { recursive: true });
        await writeFile(coverPathFor(id), meta.cover);
      }
    } catch (err) {
      // A book with no cover is still a book. Fall back to what the catalog
      // copy already says rather than failing an import over a thumbnail.
      log.warn({ err }, "cover/metadata extraction failed for import");
      meta = {
        title,
        author: book?.authors[0] ?? null,
        series: null,
        seriesIndex: null,
        subjects: book?.subjects ?? [],
        cover: null,
      };
    }

    const row: NewBookRow = {
      id,
      title: meta.title,
      author: meta.author,
      format,
      size_bytes: bytes.length,
      progress: 0,
      created_at: new Date().toISOString(),
      last_opened_at: null,
      series: meta.series,
      series_index: meta.seriesIndex,
      subjects: JSON.stringify(meta.subjects),
      // Catalog provenance: remember where it came from + its Gutenberg id so the
      // /discover UI can badge it as "In library".
      source: "gutenberg",
      source_id: String(gutenbergId),
      // Catalog imports are always EPUB books; no playback duration.
      kind: kindForFormat(format),
      duration_seconds: null,
    };
    await insertBook(row);
    return { ok: true, row };
  } catch (err) {
    await Promise.all([filePath, coverPathFor(id)].map((path) => rm(path, { force: true })));
    throw err;
  }
}
