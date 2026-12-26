import { Readable } from "node:stream";
import type { FastifyBaseLogger } from "fastify";
import type { CatalogSearchParams, CatalogSearchResponse, LibraryBook } from "@ebook-reader/shared";
import { MAX_UPLOAD_BYTES } from "../../config.js";
import { importBook } from "../library/index.js";
import { toCatalogBook } from "./mapper.js";
import { liveCatalog } from "./refresh.service.js";
import { OverCapError, SourcesFailedError, downloadEpub, type SourceOptions } from "./sources.service.js";
import type { CatalogOrder, CatalogStore } from "./store.js";

const PAGE_SIZE = 32;

export type SearchResult = { ok: true; data: CatalogSearchResponse } | { ok: false; reason: "NOT_READY" };

export type ImportResult =
  | { ok: true; book: LibraryBook }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NO_EPUB" }
  | { ok: false; reason: "TOO_LARGE" }
  | { ok: false; reason: "EMPTY" | "DOWNLOAD_FAILED"; cause: unknown };

const words = (text: string | undefined) => text?.match(/[\p{L}\p{N}]+/gu) ?? [];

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

export function searchCatalog(params: CatalogSearchParams, store = liveCatalog()): SearchResult {
  if (store === null) return { ok: false, reason: "NOT_READY" };
  const page = params.page ?? 1;
  const query = words(params.q);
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

  let bytes: Buffer;
  try {
    bytes = await downloadEpub(gutenbergId, MAX_UPLOAD_BYTES, options);
  } catch (cause) {
    if (cause instanceof OverCapError) return { ok: false, reason: "TOO_LARGE" };
    if (cause instanceof SourcesFailedError && cause.notFound) {
      return { ok: false, reason: book === undefined ? "NOT_FOUND" : "NO_EPUB" };
    }
    const empty = cause instanceof SourcesFailedError && cause.empty;
    return { ok: false, reason: empty ? "EMPTY" : "DOWNLOAD_FAILED", cause };
  }

  const imported = await importBook({
    open: () => Readable.from([bytes]),
    isWhole: () => true,
    filename: `${title}.epub`,
    format: "epub",
    source: "gutenberg",
    sourceId: String(gutenbergId),
    fallback: { title, author: book?.authors[0] ?? null, subjects: book?.subjects ?? [] },
    log,
  });
  if (imported === "EMPTY") return { ok: false, reason: "EMPTY", cause: new Error("empty download") };
  return imported === null ? { ok: false, reason: "TOO_LARGE" } : { ok: true, book: imported };
}
