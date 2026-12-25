import { z } from "zod";
import { type FileType, fileTypeSchema, mediaKindSchema } from "./file-validation.js";

/**
 * Library book contract (decisions.md D24) — the shape the API returns for a
 * saved book and the client renders as a cover card. Shared so apps/web and
 * apps/api can't drift (D11).
 *
 * The API owns storage (SQLite row + files on disk, D25); this is the *wire*
 * shape only. `filePath`/`coverPath` stay server-side and are NOT exposed —
 * the client fetches bytes via `/library/:id/file` and `/library/:id/cover`.
 */

/**
 * Where a library book came from: a user `upload` (the default) or a catalog
 * `import`. Stored on the row and surfaced on the wire so the client
 * can badge imported books and cross-reference them against a catalog id.
 */
/**
 * Where a library entry came from. `latex` was added 2026-08-27: a
 * published document is authored *here*, so calling it an `upload` would make
 * the card lie about its own provenance — and it is the one source whose entry
 * has a live draft still behind it. `inbox` was added 2026-12-22: a file the
 * server picked up from its inbox folder, not sent through a browser.
 */
export const BOOK_SOURCES = ["upload", "gutenberg", "latex", "inbox"] as const;
export const bookSourceSchema = z.enum(BOOK_SOURCES);
export type BookSource = z.infer<typeof bookSourceSchema>;

/**
 * Where a book sits in the convert machine (D34). `none` is every
 * book that has never been converted; `running` means a job is in flight;
 * `ready` and `poor` both mean a **converted book** exists and opens — `poor`
 * only adds "this looks scanned, expect little text", which the UI *warns*
 * about and never blocks on (decision 12). `failed` carries a reason and a
 * retry.
 *
 * The status lives on the **source book**, not on the converted book: it
 * describes the conversion, and the source is the row the reader is looking at
 * when it asks for one.
 */
export const CONVERT_STATUSES = ["none", "running", "ready", "poor", "failed"] as const;
export const convertStatusSchema = z.enum(CONVERT_STATUSES);
export type ConvertStatus = z.infer<typeof convertStatusSchema>;

/**
 * The format a **convert** of `format` produces — `pdf → epub`, `epub → pdf`,
 * and **null for mp3/mp4/webm**, which have no conversion target at all.
 *
 * One source of truth for the pair, deliberately shaped like `kindForFormat`:
 * the API turns the null into a 400 and the client uses it to decide whether to
 * offer the button and what to call it, and those two must never disagree about
 * what a given format converts to.
 */
export function convertTargetForFormat(format: FileType): FileType | null {
  switch (format) {
    case "pdf":
      return "epub";
    case "epub":
      return "pdf";
    default:
      return null;
  }
}

/** A book as seen by the client (no server-side paths). */
export const libraryBookSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: z.string().nullable(),
  format: fileTypeSchema,
  kind: mediaKindSchema,
  durationSeconds: z.number().nullable(),
  source: bookSourceSchema.default("upload"),
  sourceId: z.string().nullable(),
  series: z.string().nullable(),
  seriesIndex: z.number().nullable(),
  subjects: z.array(z.string()),
  hasCover: z.boolean(),
  coverVersion: z.number().nullable().default(null),
  sizeBytes: z.number().int().nonnegative(),
  progress: z.number().min(0).max(1),
  locator: z.string().nullable(),
  createdAt: z.string(),
  lastOpenedAt: z.string().nullable(),
  lastReadAt: z.string().nullable(),
  convertedFrom: z.string().nullable(),
  convertedTo: z.string().nullable(),
  convertStatus: convertStatusSchema,
  convertError: z.string().nullable(),
});
export type LibraryBook = z.infer<typeof libraryBookSchema>;

/** `GET /library` response: the gallery list. */
export const libraryListSchema = z.array(libraryBookSchema);

/** `PATCH /library/:id/progress` request body. */
export const updateProgressSchema = z.object({
  progress: z.number().min(0).max(1),
  locator: z.string().min(1).nullish(),
  profileId: z.string().optional(),
  versionId: z.string().nullish(),
  /** When the place was read, for one that is sent later. Without it the place was read now. */
  readAt: z.iso.datetime().optional(),
  /** The browser that turned the page, by an id it made once. It goes together with `turn`, or not at all. */
  device: z.string().min(1).max(64).optional(),
  /** Which page turn of that browser this is. It counts every page it turns, in whichever book. */
  turn: z.number().int().min(1).optional(),
});
export type UpdateProgressRequest = z.infer<typeof updateProgressSchema>;

/**
 * `PATCH /library/:id/progress` response: the book with the place the server has now. `turn` is that place's count, and
 * is there only when the place is from the browser that wrote, so no browser learns about another one.
 */
export const progressAnswerSchema = libraryBookSchema.extend({ turn: z.number().int().optional() });

/** Sort options for the gallery (mirrors the mockup's "Sort by" control). */
export const LIBRARY_SORTS = ["recent", "title", "author"] as const;
export const librarySortSchema = z.enum(LIBRARY_SORTS);
export type LibrarySort = z.infer<typeof librarySortSchema>;

/** Grouping options for the gallery ("none" = today's flat gallery). */
export const LIBRARY_GROUPS = ["none", "author", "series", "subject"] as const;
export const libraryGroupSchema = z.enum(LIBRARY_GROUPS);
export type LibraryGroup = z.infer<typeof libraryGroupSchema>;
