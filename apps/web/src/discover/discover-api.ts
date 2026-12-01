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
  page?: number;
}

export async function fetchCatalog(query: CatalogQuery): Promise<CatalogSearchResponse> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.topic) params.set("topic", query.topic);
  if (query.languages) params.set("languages", query.languages);
  if (query.page) params.set("page", String(query.page));
  const qs = params.toString();
  const res = await apiFetch(`/catalog/gutenberg${qs ? `?${qs}` : ""}`);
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
