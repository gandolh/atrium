import type { CatalogBook } from "@ebook-reader/shared";
import { coverUrl } from "./sources.service.js";
import type { CatalogBookRow } from "./store.js";

/** Only a `Text` has an EPUB and a cover; `Sound`, `Image`, `Dataset` and the rest have neither. */
const isBook = (row: CatalogBookRow) => row.type === "Text";

/** One catalog row in the wire shape `/discover` has always read. */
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
