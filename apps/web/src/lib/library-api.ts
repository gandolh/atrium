import {
  documentVersionSchema,
  libraryBookSchema,
  libraryListSchema,
  type DocumentVersion,
  type FileType,
  type LibraryBook,
  type LibrarySort,
} from "@ebook-reader/shared";
import { z } from "zod";
import { ApiError, apiFetch, apiUrl } from "./api-client";

export async function fetchLibrary(sort: LibrarySort): Promise<LibraryBook[]> {
  const res = await apiFetch(`/library?sort=${sort}`);
  return libraryListSchema.parse(await res.json());
}

export async function uploadBook(file: File): Promise<LibraryBook> {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch("/library", { method: "POST", body: form });
  return libraryBookSchema.parse(await res.json());
}

export async function deleteBook(id: string): Promise<void> {
  await apiFetch(`/library/${id}`, { method: "DELETE" });
}

export async function fetchBookById(id: string): Promise<LibraryBook> {
  const res = await apiFetch(`/library/${id}`);
  return libraryBookSchema.parse(await res.json());
}

export async function startConvert(
  id: string,
): Promise<{ convertedBookId: string; targetFormat: FileType } | LibraryBook> {
  const res = await apiFetch(`/library/${id}/convert`, { method: "POST" });
  const body: unknown = await res.json();
  return res.status === 200
    ? libraryBookSchema.parse(body)
    : (body as { convertedBookId: string; targetFormat: FileType });
}

export async function cancelConvert(id: string): Promise<void> {
  await apiFetch(`/library/${id}/convert`, { method: "DELETE" });
}

export async function updateProgress(
  id: string,
  progress: number,
  locator?: string | null,
  profileId?: string,
  versionId?: string | null,
  options?: { keepalive?: boolean; readAt?: string },
): Promise<LibraryBook> {
  // It says whose place it is, so it needn't wait until the server has heard who is reading.
  const goesFirst = profileId !== undefined;
  const body = { progress, locator: locator ?? null, profileId, versionId, readAt: options?.readAt };
  const res = await apiFetch(
    `/library/${id}/progress`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: options?.keepalive,
    },
    { goesFirst },
  );
  return libraryBookSchema.parse(await res.json());
}

const libraryVersionsResponseSchema = z.object({
  versions: z.array(documentVersionSchema),
  currentVersionId: z.string().nullable(),
});
export interface LibraryVersionsResult {
  versions: DocumentVersion[];
  currentVersionId: string | null;
}
export async function fetchBookVersions(id: string): Promise<LibraryVersionsResult> {
  const res = await apiFetch(`/library/${id}/versions`);
  return libraryVersionsResponseSchema.parse(await res.json());
}

export async function deleteBookVersion(id: string, versionId: string): Promise<void> {
  await apiFetch(`/library/${id}/versions/${versionId}`, { method: "DELETE" });
}

export function coverUrl(id: string, coverVersion: number | null): string {
  const url = apiUrl(`/library/${id}/cover`);
  if (coverVersion != null) url.searchParams.set("v", String(coverVersion));
  return url.toString();
}

export async function uploadCover(id: string, image: Blob): Promise<void> {
  const form = new FormData();
  form.append("file", image, `${id}.jpg`);
  await apiFetch(`/library/${id}/cover`, { method: "POST", body: form });
}

type OnProgress = (fraction: number | null) => void;

export interface FileToKeep {
  file: File;
  /** Names these bytes, so the server can say later whether it has others. */
  etag: string | null;
}

export async function fetchBookFile(
  book: LibraryBook,
  onProgress?: OnProgress,
  versionId?: string | null,
): Promise<File> {
  const qs = versionId ? `?version=${encodeURIComponent(versionId)}` : "";
  return readFile(await apiFetch(`/library/${book.id}/file${qs}`), book, onProgress);
}

export async function fetchFileToKeep(
  book: LibraryBook,
  onProgress?: OnProgress,
  headers?: HeadersInit,
): Promise<FileToKeep> {
  const res = await apiFetch(`/library/${book.id}/file`, { headers });
  return { file: await readFile(res, book, onProgress), etag: res.headers.get("ETag") };
}

/** Null when the file is still the one `etag` names. */
export async function fetchNewerFile(
  book: LibraryBook,
  etag: string | null,
  onProgress?: OnProgress,
): Promise<FileToKeep | null> {
  try {
    return await fetchFileToKeep(book, onProgress, etag === null ? undefined : { "If-None-Match": etag });
  } catch (err) {
    if (err instanceof ApiError && err.status === 304) return null;
    throw err;
  }
}

async function readFile(res: Response, book: LibraryBook, onProgress?: OnProgress): Promise<File> {
  const ext = book.format;
  const mime = ext === "pdf" ? "application/pdf" : "application/epub+zip";
  const safeName = `${book.title || book.id}.${ext}`.replace(/[/\\]/g, "_");

  let blob: Blob;
  if (res.body && book.sizeBytes > 0) {
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onProgress?.(Math.min(received / book.sizeBytes, 0.99));
    }
    blob = new Blob(chunks);
  } else {
    onProgress?.(null);
    blob = await res.blob();
  }
  onProgress?.(1);
  return new File([blob], safeName, { type: mime });
}

export function downloadUrl(id: string, versionId?: string): string {
  const url = apiUrl(`/library/${id}/file`);
  if (versionId) url.searchParams.set("version", versionId);
  url.searchParams.set("download", "1");
  return url.toString();
}
