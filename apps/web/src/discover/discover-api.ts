import {
  catalogSearchResponseSchema,
  libraryBookSchema,
  type CatalogSearchResponse,
  type LibraryBook,
} from "@ebook-reader/shared";

import { apiFetch } from "../lib/api-client";

export interface CatalogQuery {
  q?: string;
  topic?: string;
  languages?: string;
}

export async function fetchCatalog(query: CatalogQuery, page: number): Promise<CatalogSearchResponse> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.topic) params.set("topic", query.topic);
  if (query.languages) params.set("languages", query.languages);
  params.set("page", String(page));
  const res = await apiFetch(`/catalog/gutenberg?${params.toString()}`);
  return catalogSearchResponseSchema.parse(await res.json());
}

export async function importCatalogBook(gutenbergId: number): Promise<LibraryBook> {
  const res = await apiFetch("/library/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gutenbergId }),
  });
  return libraryBookSchema.parse(await res.json());
}
