import { sharp } from "../../lib/sharp.js";
import {
  LOOKUP_MAX_CANDIDATES,
  isLookupCoverRef,
  lookupSourceForKind,
  type LookupApplyRequest,
  type LookupCandidate,
  type LookupSearchParams,
  type LookupSearchResponse,
  type LookupSource,
} from "@ebook-reader/shared";
import { getBook } from "../../db/library-store.js";
import { setBookCover, updateBookMetadataFields } from "../library/index.js";
import { NoCoverError, TtlCache, fetchImage } from "./lookup-http.js";
import { coverArtArchiveUrl, searchMusicBrainz, searchWords } from "./musicbrainz.service.js";
import { openLibraryCoverUrl, searchOpenLibrary } from "./openlibrary.service.js";

const searchCache = new TtlCache<LookupCandidate[]>(15 * 60 * 1000, 200);
const thumbnailCache = new TtlCache<Buffer | null>(15 * 60 * 1000, 100);

export function clearLookupCaches(): void {
  searchCache.clear();
  thumbnailCache.clear();
}

type Upstream = { ok: false; reason: "UPSTREAM"; source: LookupSource; cause: unknown };

export type LookupSearchResult =
  | { ok: true; data: LookupSearchResponse; cached: boolean }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NO_SOURCE" }
  | { ok: false; reason: "EMPTY_QUERY" }
  | Upstream;

export type LookupApplyResult =
  | { ok: true }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NO_SOURCE" }
  | { ok: false; reason: "WRONG_SOURCE" }
  | { ok: false; reason: "NO_COVER" }
  | { ok: false; reason: "BAD_COVER" }
  | Upstream;

export type LookupThumbnailResult =
  { ok: true; bytes: Buffer } | { ok: false; reason: "BAD_REF" } | { ok: false; reason: "NO_COVER" } | Upstream;

function coverUrl(source: LookupSource, ref: string, size: "thumb" | "full"): string {
  return source === "musicbrainz" ? coverArtArchiveUrl(ref, size) : openLibraryCoverUrl(ref, size);
}

export async function searchForItem(id: string, params: LookupSearchParams): Promise<LookupSearchResult> {
  const row = await getBook(id);
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  const source = lookupSourceForKind(row.kind);
  if (!source) return { ok: false, reason: "NO_SOURCE" };

  const typed = params.title !== undefined || params.author !== undefined;
  const title = searchWords(typed ? params.title : row.title);
  const author = searchWords(typed ? params.author : row.author);
  if (!title && !author) return { ok: false, reason: "EMPTY_QUERY" };

  const key = JSON.stringify([source, title.toLowerCase(), author.toLowerCase()]);
  const hit = searchCache.get(key);
  if (hit) return { ok: true, data: { source, candidates: hit }, cached: true };

  try {
    const candidates =
      source === "musicbrainz"
        ? await searchMusicBrainz(title, author, LOOKUP_MAX_CANDIDATES)
        : await searchOpenLibrary(title, author, LOOKUP_MAX_CANDIDATES);
    searchCache.set(key, candidates);
    return { ok: true, data: { source, candidates }, cached: false };
  } catch (cause) {
    return { ok: false, reason: "UPSTREAM", source, cause };
  }
}

export async function applyLookup(id: string, body: LookupApplyRequest): Promise<LookupApplyResult> {
  const row = await getBook(id);
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  const source = lookupSourceForKind(row.kind);
  if (!source) return { ok: false, reason: "NO_SOURCE" };
  const { candidate, fields } = body;
  if (candidate.source !== source) return { ok: false, reason: "WRONG_SOURCE" };

  if (fields.cover && candidate.coverRef !== null) {
    let bytes: Buffer;
    try {
      bytes = await fetchImage(coverUrl(source, candidate.coverRef, "full"));
    } catch (cause) {
      if (cause instanceof NoCoverError) return { ok: false, reason: "NO_COVER" };
      return { ok: false, reason: "UPSTREAM", source, cause };
    }
    const set = await setBookCover(row, bytes);
    if (!set.ok) return { ok: false, reason: "BAD_COVER" };
  }

  await updateBookMetadataFields(row, {
    title: fields.title ? candidate.title : undefined,
    author: fields.author ? (candidate.author ?? undefined) : undefined,
    series: fields.series ? (candidate.series ?? undefined) : undefined,
    seriesIndex: fields.seriesIndex ? (candidate.seriesIndex ?? undefined) : undefined,
  });
  return { ok: true };
}

const THUMBNAIL_BOUND = 300;

export async function lookupThumbnail(source: LookupSource, ref: string): Promise<LookupThumbnailResult> {
  if (!isLookupCoverRef(source, ref)) return { ok: false, reason: "BAD_REF" };
  const key = `${source}/${ref}`;
  const hit = thumbnailCache.get(key);
  if (hit !== undefined) return hit ? { ok: true, bytes: hit } : { ok: false, reason: "NO_COVER" };

  let bytes: Buffer;
  try {
    bytes = await fetchImage(coverUrl(source, ref, "thumb"));
  } catch (cause) {
    if (cause instanceof NoCoverError) {
      thumbnailCache.set(key, null);
      return { ok: false, reason: "NO_COVER" };
    }
    return { ok: false, reason: "UPSTREAM", source, cause };
  }

  const thumbnail = await sharp(bytes, { limitInputPixels: 40_000_000 })
    .resize(THUMBNAIL_BOUND, THUMBNAIL_BOUND, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 78 })
    .toBuffer()
    .catch(() => null);
  thumbnailCache.set(key, thumbnail);
  return thumbnail ? { ok: true, bytes: thumbnail } : { ok: false, reason: "NO_COVER" };
}
