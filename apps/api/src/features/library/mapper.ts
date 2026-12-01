import { statSync } from "node:fs";
import type { LibraryBook } from "@ebook-reader/shared";
import { coverOwnerId, coverPathFor } from "../../lib/paths.js";
import type { BookConvertFields, NewBookRow } from "../../db/library-types.js";

export interface BookProgress {
  progress: number;
  locator: string | null;
  updated_at?: string | null;
}

const UNREAD: BookProgress = { progress: 0, locator: null };

function parseSubjects(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

function coverOf(path: string): { hasCover: boolean; coverVersion: number | null } {
  const stats = statSync(path, { throwIfNoEntry: false });
  return stats ? { hasCover: true, coverVersion: Math.trunc(stats.mtimeMs) } : { hasCover: false, coverVersion: null };
}

export function toLibraryBook(
  row: NewBookRow & Partial<BookConvertFields>,
  progress: BookProgress = UNREAD,
): LibraryBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    format: row.format,
    series: row.series,
    seriesIndex: row.series_index,
    subjects: parseSubjects(row.subjects),
    ...coverOf(coverPathFor(coverOwnerId({ id: row.id, converted_from: row.converted_from ?? null }))),
    sizeBytes: row.size_bytes,
    progress: progress.progress,
    locator: progress.locator,
    createdAt: row.created_at,
    lastOpenedAt: row.last_opened_at,
    source: row.source,
    sourceId: row.source_id,
    kind: row.kind,
    durationSeconds: row.duration_seconds,
    convertedFrom: row.converted_from ?? null,
    convertedTo: row.converted_to ?? null,
    convertStatus: row.convert_status ?? "none",
    convertError: row.convert_error ?? null,
    lastReadAt: progress.updated_at ?? null,
  };
}
