import type { LibraryBook } from "@ebook-reader/shared";

import { useReaderStore } from "../store/reader-store";
import { fetchBookFile, type LibraryVersionsResult, type OnProgress } from "./library-api";
import { getOfflineBook, nameOfflineCopy } from "./offline-store";

// A document published from LaTeX has versions. A page belongs to the version it was read in and is never used in
// another one.

/** The version this reader has a place in, or else the newest. */
export function versionToOpen({ versions, currentVersionId }: LibraryVersionsResult): string | null {
  const isStillThere = versions.some((v) => v.id === currentVersionId);
  return isStillThere ? currentVersionId : (versions[0]?.id ?? null);
}

/** The server's page in that version. It may know a page without its version, and that counts when there is only one. */
export function pageInVersion(
  onServer: LibraryBook,
  versionId: string | null,
  { versions, currentVersionId }: LibraryVersionsResult,
): string | null {
  return versionId === currentVersionId || versions.length <= 1 ? onServer.locator : null;
}

/**
 * Whether a page that only this device has still counts. Publishing sends the readers of the newest version to the
 * start of the next one, and that holds for a reader the server hasn't heard yet.
 */
export function isStillRead(versionId: string | null, { versions, currentVersionId }: LibraryVersionsResult): boolean {
  return versionId !== null && (versionId === versions[0]?.id || versionId === currentVersionId);
}

const NOT_ON_THE_LIST = "none";

/**
 * Which version the downloaded copy is. A copy from before 2026-12-23 doesn't say, so its bytes are compared, once.
 * Without a copy it can only be the only one.
 */
export async function versionOfCopy(
  id: string,
  { versions }: LibraryVersionsResult,
  onProgress?: OnProgress,
): Promise<string | null> {
  const copy = await getOfflineBook(id);
  if (!copy) return versions.length === 1 ? (versions[0]?.id ?? null) : null;
  if (copy.versionId) return copy.versionId;
  let name = NOT_ON_THE_LIST;
  for (const version of versions) {
    if (version.sizeBytes !== copy.blob.size) continue;
    if (!(await isSameFile(copy.blob, await fetchVersion(copy.book, version.id, onProgress)))) continue;
    name = version.id;
    break;
  }
  await nameOfflineCopy(id, name);
  const { loadedBookId, loadedVersionId, setLoadedVersionId } = useReaderStore.getState();
  if (loadedBookId === id && loadedVersionId === null) setLoadedVersionId(name);
  return name;
}

async function isSameFile(one: Blob, other: Blob): Promise<boolean> {
  const [bytes, others] = await Promise.all([one, other].map(async (file) => new Uint8Array(await file.arrayBuffer())));
  return bytes?.length === others?.length && bytes?.every((byte, i) => byte === others?.[i]) === true;
}

interface UnderWay {
  versionId: string | null;
  file: Promise<File>;
  hearers: Set<OnProgress>;
  stop: AbortController;
}

const underWay = new Map<string, UnderWay>();
const DEAD_AFTER_MS = 30_000;

/**
 * One download at a time for a document. An opening that stops waiting leaves it running for the next one, which joins
 * it. One of another version takes its place, and one that has been silent for long is given up.
 */
export function fetchVersion(book: LibraryBook, versionId: string | null, onProgress?: OnProgress): Promise<File> {
  const running = underWay.get(book.id);
  if (running?.versionId === versionId) {
    if (onProgress) running.hearers.add(onProgress);
    return running.file;
  }
  running?.stop.abort();

  const stop = new AbortController();
  const hearers = new Set(onProgress ? [onProgress] : []);
  const giveUp = () => stop.abort();
  let silence = setTimeout(giveUp, DEAD_AFTER_MS);
  const heard: OnProgress = (fraction) => {
    clearTimeout(silence);
    silence = setTimeout(giveUp, DEAD_AFTER_MS);
    for (const hear of hearers) hear(fraction);
  };
  const file = fetchBookFile(book, heard, versionId, stop.signal).finally(() => {
    clearTimeout(silence);
    if (underWay.get(book.id)?.stop === stop) underWay.delete(book.id);
  });
  underWay.set(book.id, { versionId, file, hearers, stop });
  return file;
}
