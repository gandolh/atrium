import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Format, LibraryBook, MediaKind } from "@ebook-reader/shared";

import { useReaderStore } from "../store/reader-store";
import { useActiveProfileId } from "./auth";
import { fetchBookById, fetchBookFile, fetchLibrary, fetchNewerFile } from "./library-api";
import { libraryKey, libraryProfileKey } from "./use-library";
import {
  getLocalProgress,
  getOfflineBook,
  hasOfflineBook,
  laterPage,
  offlineRecordToFile,
  replaceOfflineFile,
} from "./offline-store";
import { sendPendingPlace } from "./use-progress-sync";

// A book whose file is in this browser opens without the server after this long, counted from when it is asked for.
const SERVER_WAIT_MS = 2000;

// The file of a published document may be a newer one. That is worth a second more, and three between two pieces of it.
const FILE_WAIT_MORE_MS = 1000;
const FILE_SILENCE_MS = 3000;

export type HydrateStatus = "idle" | "loading" | "not-found" | "error";

export interface HydrateState {
  status: HydrateStatus;
  progress: number | null;
  book: LibraryBook | null;
  /** This reader has opened the book. One that is still loaded from before is opened anew, for its place may be old. */
  isOpen: boolean;
  /** It opened at the place kept in this browser, because the server didn't say in time where it was read last. */
  isOwnPlace: boolean;
  retry: () => void;
}

export interface Opening {
  /** On the clock of `performance.now()`. */
  until: RefObject<number>;
  isFileHere: boolean;
  isOver: boolean;
}

export function useOpening(bookId: string | undefined): Opening {
  const until = useRef(0);
  const [downloadedId, setDownloadedId] = useState<string>();
  const [overId, setOverId] = useState<string>();

  useLayoutEffect(() => {
    if (!bookId) return;
    let left = false;
    until.current = performance.now() + SERVER_WAIT_MS;
    const timer = setTimeout(() => setOverId(bookId), SERVER_WAIT_MS);
    void hasOfflineBook(bookId).then((isDownloaded) => {
      if (isDownloaded && !left) setDownloadedId(bookId);
    });
    return () => {
      left = true;
      clearTimeout(timer);
      setOverId(undefined);
    };
  }, [bookId]);

  return { until, isFileHere: downloadedId === bookId, isOver: overId === bookId };
}

interface PlaceToOpen {
  locator: string | null;
  /** Where a newer file opens. A page that only this device has was read in the older one. */
  locatorInNewer: string | null;
  isOwn: boolean;
}

// Another device may have read on, so the server says where to open. A place it hasn't heard of goes first, and the
// answer is the later one.
async function placeToOpen(
  id: string,
  profileId: string | null,
  versioned: boolean,
  until: number,
): Promise<PlaceToOpen> {
  const own = await getLocalProgress(id, profileId);
  const ask = async () => {
    if (own?.pending) return sendPendingPlace({ ...own, id }, versioned);
    const onServer = await fetchBookById(id);
    return { onServer, page: own ? laterPage(own, onServer) : onServer.locator };
  };
  const tooLate = new Promise<null>((resolve) => {
    setTimeout(resolve, Math.max(0, until - performance.now()), null);
  });
  const answer = await Promise.race([ask().catch(() => null), tooLate]);
  if (!answer) return { locator: own?.locator ?? null, locatorInNewer: null, isOwn: true };
  return { locator: answer.page, locatorInNewer: answer.onServer.locator, isOwn: false };
}

// A book's file never changes, a published document's does. The newer file takes the place of the downloaded one, also
// when it comes too late for this opening. Null when the file in this browser is the one to open.
function newerFileToOpen(
  book: LibraryBook,
  etag: string | null,
  until: number,
  onProgress: (fraction: number | null) => void,
): Promise<File | null> {
  return new Promise((resolve) => {
    let isTooLate = false;
    const giveUp = () => {
      isTooLate = true;
      resolve(null);
    };
    let timer = setTimeout(giveUp, Math.max(0, until - performance.now()));
    const heard = (fraction: number | null) => {
      if (isTooLate) return;
      clearTimeout(timer);
      timer = setTimeout(giveUp, FILE_SILENCE_MS);
      onProgress(fraction);
    };
    fetchNewerFile(book, etag, heard)
      .then(
        (newer) => {
          resolve(newer?.file ?? null);
          return newer && replaceOfflineFile(book.id, newer);
        },
        () => resolve(null),
      )
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
  });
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

export function useHydrateBook(
  bookId: string | undefined,
  kind: MediaKind = "book",
  until?: RefObject<number>,
): HydrateState {
  const isMedia = kind !== "book";
  const queryClient = useQueryClient();
  const profileId = useActiveProfileId();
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

  const [opened, setOpened] = useState<{ id: string; isOwnPlace: boolean } | null>(null);
  const isOpen = bookId !== undefined && opened?.id === bookId && loadedBookId === bookId;
  const asked = useRef<{ run: string; place: Promise<PlaceToOpen>; newer: Promise<File | null> } | null>(null);

  const needsHydrate = Boolean(bookId) && (isMedia || !isOpen);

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

    async function openFileThatIsHere(id: string): Promise<boolean> {
      const record = await getOfflineBook(id);
      if (cancelled) return false;
      const { loadedBookId, loadedFile, loadedFormat, loadedVersionId } = useReaderStore.getState();
      const isStillLoaded = loadedBookId === id && loadedVersionId === null;
      const file = record ? offlineRecordToFile(record) : isStillLoaded ? loadedFile : null;
      const format = record ? (record.format as Format) : loadedFormat;
      if (!file || !format) return false;
      if (record) setOfflineBook(record.book);
      if (asked.current?.run !== run) {
        const row = record?.book ?? cachedLibraryRow(queryClient, profileId, id);
        const document = row?.source === "latex" ? row : null;
        const waitsUntil = until?.current ?? performance.now() + SERVER_WAIT_MS;
        const showProgress = (fraction: number | null) => {
          if (asked.current?.run === run) setProgress(fraction);
        };
        asked.current = {
          run,
          place: placeToOpen(id, profileId, document !== null, waitsUntil),
          newer: document
            ? newerFileToOpen(document, record?.etag ?? null, waitsUntil + FILE_WAIT_MORE_MS, showProgress)
            : Promise.resolve(null),
        };
      }
      const [place, newer] = await Promise.all([asked.current.place, asked.current.newer]);
      if (cancelled) return false;
      setOpened({ id, isOwnPlace: place.isOwn });
      setLoadedBook(newer ?? file, format, id, resumeLocation(newer ? place.locatorInNewer : place.locator, format));
      setProgress(1);
      settle("idle");
      return true;
    }

    void (async () => {
      try {
        if (await openFileThatIsHere(bookId)) return;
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
        if (cancelled) return;
        setOpened({ id: found.id, isOwnPlace: false });
        setLoadedBook(file, found.format as Format, found.id, initialLocation);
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
    until,
    profileId,
    queryClient,
    needsDirectFetch,
    directBook.data,
    directBook.isPending,
    directBook.isFetching,
  ]);

  const retry = useCallback(() => {
    if (library.isError) void library.refetch();
    setAttempt((a) => a + 1);
  }, [library]);

  return { status, progress, book, isOpen, isOwnPlace: isOpen && opened.isOwnPlace, retry };
}
