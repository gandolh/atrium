import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Format, LibraryBook, MediaKind } from "@ebook-reader/shared";

import { useReaderStore } from "../store/reader-store";
import { useActiveProfileId } from "./auth";
import { fetchBookById, fetchBookFile, fetchLibrary } from "./library-api";
import { libraryKey, libraryProfileKey } from "./use-library";
import { getLocalProgress, getOfflineBook, offlineRecordToFile, resolveOfflineResume } from "./offline-store";

export type HydrateStatus = "idle" | "loading" | "not-found" | "error";

export interface HydrateState {
  status: HydrateStatus;
  progress: number | null;
  book: LibraryBook | null;
  retry: () => void;
}

function resumeLocation(locator: string | null, format: LibraryBook["format"]): number | string | null {
  if (!locator) return null;
  if (format === "pdf") {
    const page = Number(locator);
    return Number.isFinite(page) && page >= 1 ? page : null;
  }
  return locator;
}

function cachedLibraryRow(client: QueryClient, profileId: string | null, bookId: string): LibraryBook | null {
  for (const [, data] of client.getQueriesData<LibraryBook[]>({
    queryKey: libraryProfileKey(profileId),
  })) {
    const found = data?.find((b) => b.id === bookId);
    if (found) return found;
  }
  return null;
}

export function useHydrateBook(bookId: string | undefined, kind: MediaKind = "book"): HydrateState {
  const isMedia = kind !== "book";
  const queryClient = useQueryClient();
  const profileId = useActiveProfileId();
  const loadedFile = useReaderStore((s) => s.loadedFile);
  const loadedBookId = useReaderStore((s) => s.loadedBookId);
  const setLoadedBook = useReaderStore((s) => s.setLoadedBook);
  const [settled, setSettled] = useState<{ run: string; status: HydrateStatus } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [offlineBook, setOfflineBook] = useState<LibraryBook | null>(null);
  const [offlineFor, setOfflineFor] = useState(bookId);
  if (offlineFor !== bookId) {
    setOfflineFor(bookId);
    setOfflineBook(null);
  }

  useLayoutEffect(() => {
    const state = useReaderStore.getState();
    if (!isMedia && bookId && state.loadedBookId === bookId && state.loadedVersionId !== null) {
      state.clearLoadedBook();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsHydrate = isMedia ? Boolean(bookId) : Boolean(bookId) && (!loadedFile || loadedBookId !== bookId);

  const library = useQuery({
    queryKey: libraryKey(profileId, "recent"),
    queryFn: () => fetchLibrary("recent"),
    enabled: needsHydrate,
  });

  const listHasBook = library.data?.some((b) => b.id === bookId) ?? false;
  const needsDirectFetch = !isMedia && needsHydrate && !library.isPending && !listHasBook;
  const directBook = useQuery({
    queryKey: ["library", "book", bookId] as const,
    queryFn: () => fetchBookById(bookId as string),
    enabled: Boolean(bookId) && needsDirectFetch,
    retry: false,
  });

  const book = useMemo(() => {
    const live = library.data?.find((b) => b.id === bookId);
    if (live) return live;
    if (offlineBook && offlineBook.id === bookId) return offlineBook;
    if (!library.data && bookId) return cachedLibraryRow(queryClient, profileId, bookId);
    if (directBook.data && directBook.data.id === bookId) return directBook.data;
    return null;
  }, [library.data, bookId, offlineBook, queryClient, profileId, directBook.data]);

  // A book's status comes from the open that is running; a new book, profile or retry starts it again at "loading".
  const run = `${bookId ?? ""}|${profileId ?? ""}|${attempt}`;
  let status: HydrateStatus;
  if (!needsHydrate || !bookId) status = "idle";
  else if (isMedia) {
    if (library.isPending) status = "loading";
    else if (library.isError) status = "error";
    else status = library.data?.some((b) => b.id === bookId) ? "idle" : "not-found";
  } else status = settled?.run === run ? settled.status : "loading";

  useEffect(() => {
    if (!needsHydrate || !bookId || isMedia) return;

    let cancelled = false;
    const settle = (next: HydrateStatus) => {
      if (!cancelled) setSettled({ run, status: next });
    };

    async function openFromOfflineStore(id: string): Promise<boolean> {
      const record = await getOfflineBook(id);
      if (cancelled || !record) return false;
      const local = await getLocalProgress(id, profileId);
      if (cancelled) return false;
      setOfflineBook(record.book);
      const wireLocator = resolveOfflineResume(local);
      const initialLocation = resumeLocation(wireLocator, record.format);
      setLoadedBook(offlineRecordToFile(record), record.format as Format, record.id, initialLocation);
      setProgress(1);
      settle("idle");
      return true;
    }

    void (async () => {
      try {
        if (await openFromOfflineStore(bookId)) return;
      } catch {
        // Offline store unavailable/errored — fall through to the network path.
      }
      if (cancelled) return;

      if (library.isPending) {
        settle("loading");
        return;
      }
      if (library.isError) {
        settle("error");
        return;
      }
      let found = library.data?.find((b) => b.id === bookId);
      if (!found && needsDirectFetch) {
        if (directBook.isPending || directBook.isFetching) {
          settle("loading");
          return;
        }
        if (directBook.data && directBook.data.id === bookId) {
          found = directBook.data;
        }
      }
      if (!found) {
        settle("not-found");
        return;
      }

      if (found.kind !== "book") {
        settle("idle");
        return;
      }

      settle("loading");
      setProgress(found.sizeBytes > 0 ? 0 : null);
      let own: LibraryBook = found;
      try {
        own = await fetchBookById(found.id);
      } catch {
        // Fall back to the list row.
      }
      if (cancelled) return;
      const initialLocation = resumeLocation(own.locator, found.format);
      try {
        const file = await fetchBookFile(found, (fraction) => {
          if (!cancelled) setProgress(fraction);
        });
        if (!cancelled) setLoadedBook(file, found.format as Format, found.id, initialLocation);
      } catch {
        if (!cancelled) {
          setProgress(null);
          settle("error");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    needsHydrate,
    bookId,
    isMedia,
    library.isPending,
    library.isError,
    library.data,
    setLoadedBook,
    run,
    profileId,
    needsDirectFetch,
    directBook.data,
    directBook.isPending,
    directBook.isFetching,
  ]);

  const retry = useCallback(() => {
    if (library.isError) void library.refetch();
    setAttempt((a) => a + 1);
  }, [library]);

  return { status, progress, book, retry };
}
