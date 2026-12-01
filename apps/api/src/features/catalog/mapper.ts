import type { CatalogBook } from "@ebook-reader/shared";
import { coverUrl } from "./sources.service.js";
import type { CatalogBookRow } from "./store.js";

const isBook = (row: CatalogBookRow) => row.type === "Text";

export function toCatalogBook(row: CatalogBookRow): CatalogBook {
  return {
    id: row.id,
    title: row.title,
    authors: row.authors,
    subjects: row.subjects,
    languages: row.languages,
    coverUrl: isBook(row) ? coverUrl(row.id) : null,
    downloadCount: row.downloads,
    epubAvailable: isBook(row),
  };
}
