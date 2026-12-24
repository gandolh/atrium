import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type { FastifyBaseLogger } from "fastify";
import {
  isFileSizeValid,
  kindForFormat,
  type FileType,
  type LibraryBook,
  type LibrarySort,
} from "@ebook-reader/shared";
import { LIBRARY_FILES_DIR, MAX_UPLOAD_BYTES, THUMBNAILS_DIR } from "../../config.js";
import { coverOwnerId, coverPathFor, filePathFor, versionPdfPathFor, versionZipPathFor } from "../../lib/paths.js";
import { deleteTrack } from "../jukebox/index.js";
import { listDocumentVersions } from "../../db/latex-store.js";
import { getProfileProgress, listProfileProgress } from "../../db/profiles-store.js";
import { UPLOADING_SUFFIX, addingMarkerFor, cancelConvert, deleteConversion, isConverting } from "./convert.service.js";
import { extractMeta, toVideoThumbnail } from "./extract.service.js";
import { toLibraryBook } from "./mapper.js";
import {
  deleteBook,
  getBook,
  getConvertedBook,
  insertBook,
  listBooks,
  setBookMetadata,
} from "../../db/library-store.js";
import type { BookRow, NewBookRow } from "../../db/library-types.js";

export type UploadResult = { ok: true; book: LibraryBook } | { ok: false; reason: "TOO_LARGE" | "EMPTY" };

export type SetCoverResult = { ok: true } | { ok: false; reason: "NOT_AN_IMAGE" };

export async function uploadBook(
  file: Readable & { truncated: boolean },
  filename: string,
  format: FileType,
  log: FastifyBaseLogger,
): Promise<UploadResult> {
  const book = await importBook({
    open: () => file,
    isWhole: () => !file.truncated,
    filename,
    format,
    source: "upload",
    log,
  });
  if (book === "EMPTY") return { ok: false, reason: "EMPTY" };
  return book === null ? { ok: false, reason: "TOO_LARGE" } : { ok: true, book };
}

export interface ImportRequest {
  open: () => Readable;
  isWhole: () => boolean | Promise<boolean>;
  filename: string;
  format: FileType;
  source: "upload" | "inbox" | "gutenberg";
  /** The book's id at its source. */
  sourceId?: string;
  /** What the row says when the file's own details can't be read. */
  fallback?: { title: string; author: string | null; subjects: string[] };
  log: FastifyBaseLogger;
}

export async function importBook({
  open,
  isWhole,
  filename,
  format,
  source,
  sourceId,
  fallback,
  log,
}: ImportRequest): Promise<LibraryBook | "EMPTY" | null> {
  const id = randomUUID();
  const filePath = filePathFor(id, format);
  const partPath = filePath + UPLOADING_SUFFIX;
  const marker = addingMarkerFor(filePath);
  await mkdir(LIBRARY_FILES_DIR, { recursive: true });

  try {
    await pipeline(open(), createWriteStream(partPath));
    if (!(await isWhole())) {
      await rm(partPath, { force: true });
      return null;
    }
    const { size } = await stat(partPath);
    if (size === 0) {
      await rm(partPath, { force: true });
      return "EMPTY";
    }
    if (!isFileSizeValid(size, MAX_UPLOAD_BYTES)) {
      await rm(partPath, { force: true });
      return null;
    }

    let meta;
    try {
      const bytes = await readFile(partPath);
      meta = await extractMeta(bytes, format, filename);
      if (meta.cover) {
        await mkdir(THUMBNAILS_DIR, { recursive: true });
        await writeFile(coverPathFor(id), meta.cover);
      }
    } catch (err) {
      log.warn({ err }, "cover/metadata extraction failed");
      meta = {
        ...(fallback ?? { title: filename, author: null, subjects: [] }),
        series: null,
        seriesIndex: null,
        cover: null,
        durationSeconds: null,
      };
    }

    const row: NewBookRow = {
      id,
      title: meta.title,
      author: meta.author,
      format,
      size_bytes: size,
      progress: 0,
      created_at: new Date().toISOString(),
      last_opened_at: null,
      series: meta.series,
      series_index: meta.seriesIndex,
      subjects: JSON.stringify(meta.subjects),
      source,
      source_id: sourceId ?? null,
      kind: kindForFormat(format),
      duration_seconds: meta.durationSeconds,
    };
    // Until the row is in, the next start takes the marker to mean that nothing names the file.
    await writeFile(marker, "");
    await rename(partPath, filePath);
    await insertBook(row);
    await rm(marker, { force: true }).catch(() => {});
    return toLibraryBook(row);
  } catch (err) {
    await Promise.all([partPath, filePath, marker, coverPathFor(id)].map((path) => rm(path, { force: true })));
    throw err;
  }
}

export async function listLibraryForProfile(profileId: string, sort: LibrarySort): Promise<LibraryBook[]> {
  const [rows, progress] = await Promise.all([listBooks(sort), listProfileProgress(profileId)]);
  const progressByBook = new Map(progress.map((p) => [p.book_id, p]));

  return rows.map((row) => {
    const own = progressByBook.get(row.id);
    const twin = row.converted_to ? progressByBook.get(row.converted_to) : undefined;
    const newer = twin && (!own || (twin.updated_at ?? "") > (own.updated_at ?? "")) ? twin : own;
    return toLibraryBook(row, newer ?? { progress: 0, locator: null });
  });
}

export async function getBookForProfile(profileId: string, id: string): Promise<LibraryBook | undefined> {
  const row = await getBook(id);
  if (!row) return undefined;
  const progress = await getProfileProgress(profileId, id);
  return toLibraryBook(row, progress ?? { progress: 0, locator: null });
}

export async function setBookCover(row: BookRow, bytes: Buffer): Promise<SetCoverResult> {
  const thumbnail = await toVideoThumbnail(bytes);
  if (!thumbnail) return { ok: false, reason: "NOT_AN_IMAGE" };

  const coverPath = coverPathFor(coverOwnerId(row));
  await mkdir(THUMBNAILS_DIR, { recursive: true });
  const temp = `${coverPath}.upload-${randomUUID()}`;
  try {
    await writeFile(temp, thumbnail);
    await rename(temp, coverPath);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => {});
    throw err;
  }
  return { ok: true };
}

export interface MetadataUpdate {
  title?: string;
  author?: string;
  series?: string;
  seriesIndex?: number;
}

export async function updateBookMetadataFields(row: BookRow, update: MetadataUpdate): Promise<void> {
  const fields: Partial<Pick<BookRow, "title" | "author" | "series" | "series_index">> = {};
  if (update.title !== undefined) fields.title = update.title;
  if (update.author !== undefined) fields.author = update.author;
  if (update.series !== undefined) fields.series = update.series;
  if (update.seriesIndex !== undefined) fields.series_index = update.seriesIndex;
  const ids = [row.id, row.converted_from, row.converted_to].filter((id): id is string => id !== null);
  await setBookMetadata(ids, fields);
}

export type CancelConvertResult = { ok: true; what: "cancelled" | "deleted" } | { ok: false; reason: "NOTHING_TO_DO" };

export async function cancelOrDeleteConversion(id: string): Promise<CancelConvertResult> {
  const converting = isConverting(id);
  if (converting && (await cancelConvert(id))) return { ok: true, what: "cancelled" };

  const converted = await getConvertedBook(id);
  if (!converted) return converting ? { ok: true, what: "cancelled" } : { ok: false, reason: "NOTHING_TO_DO" };

  await deleteConversion(id, converted);
  return { ok: true, what: converting ? "cancelled" : "deleted" };
}

export async function deleteBookWithArtifacts(row: BookRow, log: FastifyBaseLogger): Promise<void> {
  const id = row.id;

  const versions = await listDocumentVersions(id);

  if (row.converted_from !== null) {
    await deleteConversion(row.converted_from, row);
  } else {
    if (isConverting(id)) await cancelConvert(id);
    const linkedConverted = await getConvertedBook(id);

    if (row.kind === "audio") {
      await deleteTrack(id, (trx) => deleteBook(id, trx));
    } else {
      await deleteBook(id);
    }
    // A Convert that was still claiming its slot at the first look has started Calibre by now.
    if (isConverting(id)) await cancelConvert(id);
    await rm(filePathFor(row.id, row.format), { force: true });
    await rm(coverPathFor(row.id), { force: true });
    if (linkedConverted) {
      await rm(filePathFor(linkedConverted.id, linkedConverted.format), { force: true });
    }
  }

  for (const version of versions) {
    await rm(versionPdfPathFor(version.id), { force: true });
    await rm(versionZipPathFor(version.id), { force: true });
  }
  if (versions.length > 0) {
    log.info({ bookId: id, versions: versions.length }, "deleted a published document and its versions");
  }
}
