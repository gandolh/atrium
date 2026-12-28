import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { LibraryBook, LibrarySort } from "@ebook-reader/shared";

import { ApiError, serverSentence } from "./api-client";
import { useActiveProfileId, useAuthStore } from "./auth";
import { askForPlace, fetchVersion, versionToOpen } from "./document-version";
import {
  cancelConvert,
  deleteBook,
  deleteBookVersion,
  fetchBookById,
  fetchBookVersions,
  fetchLibrary,
  startConvert,
  uploadBook,
} from "./library-api";
import {
  deleteOfflineBook,
  getStorageEstimate,
  isOfflineSupported,
  listOfflineBooks,
  putOfflineBook,
  getLocalProgress,
  putServerPlace,
  refreshOfflineSnapshots,
  type OfflineBookSummary,
  type StorageEstimate,
} from "./offline-store";
import { captureAndUploadVideoCover } from "./video-cover";

const EMPTY_BOOKS: LibraryBook[] = [];
const EMPTY_SUMMARIES: OfflineBookSummary[] = [];

export const libraryKey = (profileId: string | null, sort: LibrarySort) => ["library", profileId, sort] as const;
export const libraryProfileKey = (profileId: string | null) => ["library", profileId] as const;
const bookKey = (id: string) => ["library", "book", id] as const;

const offlineBooksKey = (profileId: string | null) => ["offline", "books", profileId] as const;
const offlineBooksPrefix = ["offline", "books"] as const;
const offlineStorageKey = ["offline", "storage"] as const;

export function useLibrary(sort: LibrarySort) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: libraryKey(profileId, sort),
    queryFn: () => fetchLibrary(sort),
  });
}

export function useUploadBook() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (file: File) => uploadBook(file),
    onSuccess: (book, file) => {
      void qc.invalidateQueries({ queryKey: ["library"] });
      startUploadCoverCapture(book, file, qc);
    },
  });
}

export interface UploadQueueProgress {
  current: number;
  total: number;
}

export interface FailedUpload {
  name: string;
  reason: string;
}

function whyItFailed(error: unknown): string {
  return (
    serverSentence(error) ??
    (error instanceof ApiError ? "Couldn't add it. Try again." : "The server didn't answer. Try again.")
  );
}

export function useUploadQueue() {
  const { mutateAsync: uploadFile } = useUploadBook();

  const pending = useRef<File[]>([]);
  const running = useRef(false);
  const counts = useRef({ done: 0, total: 0 });
  const [progress, setProgress] = useState<UploadQueueProgress | null>(null);
  const [failed, setFailed] = useState<FailedUpload[]>([]);

  const add = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      if (!running.current) setFailed([]);
      pending.current.push(...files);
      counts.current.total += files.length;
      setProgress({ current: counts.current.done + 1, total: counts.current.total });
      if (running.current) return;

      running.current = true;
      void (async () => {
        for (let file = pending.current.shift(); file; file = pending.current.shift()) {
          setProgress({ current: counts.current.done + 1, total: counts.current.total });
          try {
            await uploadFile(file);
          } catch (error) {
            const failure = { name: file.name, reason: whyItFailed(error) };
            setFailed((all) => [...all, failure]);
          }
          counts.current.done += 1;
        }
        running.current = false;
        counts.current = { done: 0, total: 0 };
        setProgress(null);
      })();
    },
    [uploadFile],
  );

  return { add, progress, failed };
}

function startUploadCoverCapture(book: LibraryBook, file: File, qc: QueryClient): void {
  if (book.kind !== "video" || book.hasCover) return;

  void captureAndUploadVideoCover(book.id, { kind: "file", file }).then((outcome) => {
    if (outcome.stored) void qc.invalidateQueries({ queryKey: ["library"] });
  });
}

export function useDeleteBook(meta: { handlesError?: boolean } = {}) {
  const qc = useQueryClient();
  return useMutation({
    meta,
    mutationFn: (book: LibraryBook) => deleteBook(book.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["library"] });
    },
  });
}

export function useConvertingBook(seed: LibraryBook) {
  return useQuery({
    queryKey: bookKey(seed.id),
    queryFn: () => fetchBookById(seed.id),
    initialData: seed,
    refetchInterval: (query) => (query.state.data?.convertStatus === "running" ? 30_000 : false),
  });
}

export function useStartConvert() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (id: string) => startConvert(id),
    onSuccess: (_result, id) => {
      void qc.invalidateQueries({ queryKey: bookKey(id) });
    },
  });
}

/** Stops a conversion that runs, or deletes the copy of one that is done. It ends once the lists know. */
export function useCancelConvert() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (id: string) => cancelConvert(id),
    // The reader finds the copy in the list. The copy's own row isn't asked for again: it is gone.
    onSuccess: async (_result, id) => {
      const lists = libraryProfileKey(useAuthStore.getState().activeProfileId);
      await Promise.all([lists, bookKey(id)].map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
  });
}

export const bookVersionsKey = (bookId: string) => ["library", "book-versions", bookId] as const;

export function useBookVersions(bookId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: bookVersionsKey(bookId ?? ""),
    queryFn: () => fetchBookVersions(bookId as string),
    enabled: Boolean(bookId) && enabled,
  });
}

export function useDeleteBookVersion(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (versionId: string) => deleteBookVersion(bookId, versionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookVersionsKey(bookId) });
    },
  });
}

function useOfflineBooksQuery() {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: offlineBooksKey(profileId),
    queryFn: () => listOfflineBooks(profileId),
    staleTime: Infinity,
    gcTime: Infinity,
    networkMode: "always",
  });
}

export interface LibraryListResult {
  books: LibraryBook[];
  isOffline: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

export function useLibraryList(sort: LibrarySort): LibraryListResult {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  const query = useLibrary(sort);
  const offline = useOfflineBooksQuery();

  // The list that was kept may be older than a page this device has sent since. Only a list that came from the server while
  // this is on the screen is handed over. A new list that says the same is the same array, so the time it came tells.
  const { data, dataUpdatedAt: cameAt } = query;
  const seen = useRef<{ list: string; cameAt: number } | null>(null);
  useEffect(() => {
    const list = `${profileId ?? ""}|${sort}`;
    const hasCome = seen.current?.list === list && seen.current.cameAt !== cameAt;
    seen.current = { list, cameAt };
    const keptList = () => qc.getQueryData<LibraryBook[]>(libraryKey(profileId, sort));
    if (hasCome && data) void refreshOfflineSnapshots(data, profileId, keptList);
  }, [qc, data, cameAt, profileId, sort]);

  const serverBooks = query.data ?? null;
  const cachedBooks = offline.data ?? EMPTY_SUMMARIES;

  const fellBack =
    !serverBooks &&
    (query.isError || (typeof navigator !== "undefined" && !navigator.onLine)) &&
    cachedBooks.length > 0;

  const books = useMemo<LibraryBook[]>(() => {
    if (serverBooks) return serverBooks;
    return fellBack ? cachedBooks.map((b) => b.book) : EMPTY_BOOKS;
  }, [serverBooks, fellBack, cachedBooks]);

  const refetch = useCallback(() => void query.refetch(), [query]);

  return {
    books,
    isOffline: fellBack,
    isLoading: !serverBooks && query.isLoading && !fellBack,
    isError: !serverBooks && query.isError && !fellBack,
    refetch,
  };
}

const PLACE_WAIT_MS = 2000;

// The list on the screen may be older than what was read elsewhere, and the copy may be opened before there is another.
async function keepPlaceForCopy(book: LibraryBook, copyVersionId: string | null): Promise<void> {
  const profileId = useAuthStore.getState().activeProfileId;
  const before = await getLocalProgress(book.id, profileId);
  const { versionId, locator, progress } = await askForPlace(book.id, book.source === "latex");
  if (versionId !== copyVersionId || useAuthStore.getState().activeProfileId !== profileId) return;
  await putServerPlace(book.id, { progress, locator, versionId, profileId, updatedAt: Date.now() }, before);
}

export type OfflineDownloadStatus = "idle" | "downloading" | "downloaded" | "error";

export interface OfflineDownloadManager {
  isSupported: boolean;
  downloadedIds: Set<string>;
  downloaded: OfflineBookSummary[];
  storage: StorageEstimate | null;
  stateOf: (id: string) => OfflineDownloadStatus;
  progressOf: (id: string) => number | null | undefined;
  download: (book: LibraryBook) => void;
  remove: (id: string) => void;
}

interface InFlight {
  status: "downloading" | "error";
  progress: number | null;
}

export function useOfflineDownload(): OfflineDownloadManager {
  const qc = useQueryClient();
  const offline = useOfflineBooksQuery();
  const storage = useQuery({
    queryKey: offlineStorageKey,
    queryFn: () => getStorageEstimate(),
    staleTime: 5_000,
  });

  const [inFlight, setInFlight] = useState<Record<string, InFlight>>({});

  const downloaded = offline.data ?? [];
  const downloadedIds = new Set(downloaded.map((b) => b.id));

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: offlineBooksPrefix });
    void qc.invalidateQueries({ queryKey: offlineStorageKey });
  }, [qc]);

  const download = useCallback(
    (book: LibraryBook) => {
      if (!isOfflineSupported()) return;
      setInFlight((m) => ({ ...m, [book.id]: { status: "downloading", progress: book.sizeBytes > 0 ? 0 : null } }));
      void (async () => {
        try {
          const versionId = book.source === "latex" ? versionToOpen(await fetchBookVersions(book.id)) : null;
          const file = await fetchVersion(book, versionId, (fraction) => {
            setInFlight((m) => ({ ...m, [book.id]: { status: "downloading", progress: fraction } }));
          });
          await putOfflineBook(book, file, versionId);
          // The book is here. Its place is kept when it comes, also when that is later.
          const place = keepPlaceForCopy(book, versionId).catch(() => undefined);
          await Promise.race([place, new Promise((done) => setTimeout(done, PLACE_WAIT_MS))]);
          setInFlight((m) => {
            const next = { ...m };
            delete next[book.id];
            return next;
          });
          invalidate();
        } catch {
          setInFlight((m) => ({ ...m, [book.id]: { status: "error", progress: null } }));
        }
      })();
    },
    [invalidate],
  );

  const remove = useCallback(
    (id: string) => {
      void (async () => {
        try {
          await deleteOfflineBook(id);
          setInFlight((m) => {
            const next = { ...m };
            delete next[id];
            return next;
          });
        } catch {
          setInFlight((m) => ({ ...m, [id]: { status: "error", progress: null } }));
        } finally {
          invalidate();
        }
      })();
    },
    [invalidate],
  );

  const stateOf = useCallback(
    (id: string): OfflineDownloadStatus => {
      const flight = inFlight[id];
      if (flight) return flight.status;
      return downloadedIds.has(id) ? "downloaded" : "idle";
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inFlight, offline.data],
  );

  const progressOf = useCallback((id: string): number | null | undefined => inFlight[id]?.progress, [inFlight]);

  return {
    isSupported: isOfflineSupported(),
    downloadedIds,
    downloaded,
    storage: storage.data ?? null,
    stateOf,
    progressOf,
    download,
    remove,
  };
}
