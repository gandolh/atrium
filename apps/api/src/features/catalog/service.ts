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

const PAGE_SIZE = 32;

export type SearchResult = { ok: true; data: CatalogSearchResponse } | { ok: false; reason: "NOT_READY" };

export type ImportResult =
  | { ok: true; row: NewBookRow }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NO_EPUB" }
  | { ok: false; reason: "TOO_LARGE" }
  | { ok: false; reason: "DOWNLOAD_FAILED"; cause: unknown };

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
    return { ok: false, reason: "DOWNLOAD_FAILED", cause };
  }

  const id = randomUUID();
  const format = "epub" as const;
  await mkdir(LIBRARY_FILES_DIR, { recursive: true });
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
      source: "gutenberg",
      source_id: String(gutenbergId),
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
