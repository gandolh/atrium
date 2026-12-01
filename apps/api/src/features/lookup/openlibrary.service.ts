import { z } from "zod";
import { isLookupCoverRef, lookupCandidateSchema, type LookupCandidate } from "@ebook-reader/shared";
import { fetchJson } from "./lookup-http.js";

const OPEN_LIBRARY_SEARCH_URL = "https://openlibrary.org/search.json";
const OPEN_LIBRARY_COVERS_URL = "https://covers.openlibrary.org";

const docSchema = z.object({
  key: z.string(),
  title: z.string().nullish(),
  author_name: z.array(z.string()).nullish(),
  first_publish_year: z.number().nullish(),
  cover_i: z.number().nullish(),
});
type OpenLibraryDoc = z.infer<typeof docSchema>;

const searchResponseSchema = z.object({ docs: z.array(docSchema).default([]) });

function authors(doc: OpenLibraryDoc): string | null {
  const names = (doc.author_name ?? []).map((name) => name.trim()).filter(Boolean);
  return names.length > 0 ? names.slice(0, 3).join(", ").slice(0, 500) : null;
}

function toCandidate(doc: OpenLibraryDoc): LookupCandidate | null {
  const cover = doc.cover_i != null ? String(doc.cover_i) : null;
  const parsed = lookupCandidateSchema.safeParse({
    source: "openlibrary",
    sourceId: doc.key,
    title: (doc.title ?? "").trim().slice(0, 500),
    author: authors(doc),
    series: null,
    seriesIndex: null,
    year: doc.first_publish_year != null && Number.isInteger(doc.first_publish_year) ? doc.first_publish_year : null,
    coverRef: cover && isLookupCoverRef("openlibrary", cover) ? cover : null,
  });
  return parsed.success ? parsed.data : null;
}

export async function searchOpenLibrary(title: string, author: string, limit: number): Promise<LookupCandidate[]> {
  const url = new URL(OPEN_LIBRARY_SEARCH_URL);
  url.searchParams.set("q", [title, author].filter(Boolean).join(" "));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("fields", "key,title,author_name,first_publish_year,cover_i");
  const { docs } = searchResponseSchema.parse(await fetchJson(url.toString()));
  return docs.map(toCandidate).filter((c): c is LookupCandidate => c !== null);
}

export function openLibraryCoverUrl(coverId: string, size: "thumb" | "full"): string {
  return `${OPEN_LIBRARY_COVERS_URL}/b/id/${coverId}-${size === "thumb" ? "M" : "L"}.jpg?default=false`;
}
