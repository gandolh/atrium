import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { Format, LibraryBook, MediaKind } from "@ebook-reader/shared";

import { useReaderStore } from "../store/reader-store";
import { ApiError, serverSentence } from "./api-client";
import { useActiveProfileId } from "./auth";
import { askForPlace, fetchVersion, isStillRead, versionOfCopy } from "./document-version";
import { fetchBookById, fetchLibrary } from "./library-api";
import { queryClient } from "./query-client";
import { bookVersionsKey, libraryKey, libraryProfileKey } from "./use-library";
import {
  getLocalProgress,
  getOfflineBook,
  hasOfflineBook,
  offlineRecordToFile,
  replaceOfflineFile,
  type PlaceHere,
} from "./offline-store";
import { sendPendingPlace } from "./use-progress-sync";

// A book whose file is in this browser opens without the server after this long, counted from when it is asked for.
const SERVER_WAIT_MS = 2000;

// The file of another version of a document gets a second more, and three between two pieces of it.
const FILE_WAIT_MORE_MS = 1000;
const FILE_SILENCE_MS = 3000;

/** "file-missing": the server answered, and it has the book without its file. */
export type HydrateStatus = "idle" | "loading" | "not-found" | "file-missing" | "error";

export interface HydrateState {
  status: HydrateStatus;
  progress: number | null;
  book: LibraryBook | null;
  /** This reader has opened the book. One that is still loaded from before is opened anew, for its place may be old. */
  isOpen: boolean;
  /**
   * It opened at the place kept in this browser, because the server didn't say in time where it was read last. No longer
   * so once the reader picks another version.
   */
  isOwnPlace: boolean;
  /** When the server was asked for the place it opened at. Null at the browser's own, and after picking another version. */
  askedAt: number | null;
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

interface Copy {
  file: File;
  /** Null for a book, and for a copy of a document that doesn't say. */
  versionId: string | null;
}

interface ToOpen extends Copy {
  locator: string | null;
  isOwnPlace: boolean;
}

// Another device may have read on, so the server says where to open. A place it hasn't heard of goes first, and the
// answer is the later one.
async function placeOnServer(id: string, own: PlaceHere | null, isDocument: boolean) {
  const sent = own?.pending ? await sendPendingPlace({ ...own, id }, isDocument) : null;
  const place = await askForPlace(id, isDocument, sent);
  if (isDocument) queryClient.setQueryData(bookVersionsKey(id), place.versions);
  return place;
}

interface FromHere {
  book: LibraryBook;
  downloaded: Copy | null;
  loaded: Copy | null;
  profileId: string | null;
  until: number;
  onProgress: (fraction: number | null) => void;
}

// Opens a book whose file is in this browser. Its place comes from the server when that answers in time, and otherwise
// from this device. A document may have another version by now. Its file takes the place of the downloaded one, also when
// it comes too late for this opening.
async function openFromHere(from: FromHere): Promise<ToOpen | null> {
  const { book, downloaded, loaded, profileId, until, onProgress } = from;
  const isDocument = book.source === "latex";
  const own = await getLocalProgress(book.id, profileId);
  const copies = [downloaded, loaded].filter((copy) => copy !== null);
  const here = copies.find((copy) => copy.versionId === own?.versionId) ?? copies[0];
  if (!here) return null;
  // Not before it is needed: the version of an old copy may be known by then.
  const alone = (): ToOpen => {
    const isOfOther = own?.versionId && here.versionId && own.versionId !== here.versionId;
    return { ...here, locator: isOfOther ? null : (own?.locator ?? null), isOwnPlace: true };
  };

  const limit = timeLimit(until);
  const heard = (fraction: number | null) => {
    if (limit.isOver()) return;
    limit.moveTo(performance.now() + FILE_SILENCE_MS);
    onProgress(fraction);
  };
  const ask = async (): Promise<ToOpen> => {
    const place = await placeOnServer(book.id, own, isDocument);
    const { versionId, locator, versions } = place;
    if (!isDocument) return { ...here, locator, isOwnPlace: false };

    limit.moveTo(until + FILE_WAIT_MORE_MS);
    if (downloaded && !downloaded.versionId) downloaded.versionId = await versionOfCopy(book.id, versions, heard);
    const file =
      copies.find((copy) => copy.versionId === versionId)?.file ?? (await fetchVersion(book, versionId, heard));
    if (downloaded && downloaded.versionId !== versionId) {
      const read = { progress: place.progress, locator, versionId, profileId, updatedAt: Date.now() };
      // What was read in the old copy goes with it, unless it still counts and is on its way to the server. A page of the
      // new version that was read since the server was asked is later than its answer.
      const isKept = (now: PlaceHere) =>
        now.pending
          ? isStillRead(now.versionId ?? null, versions)
          : now.versionId === versionId && now.updatedAt !== own?.updatedAt;
      await replaceOfflineFile(book.id, file, versionId, read, isKept).catch(() => undefined);
    }
    return { file, versionId, locator, isOwnPlace: false };
  };
  return Promise.race([ask().catch(alone), limit.passed.then(alone)]).finally(limit.end);
}

/** On the clock of `performance.now()`. It can be moved until it has passed. */
function timeLimit(until: number) {
  let timer: ReturnType<typeof setTimeout>;
  let isOver = false;
  let pass: () => void;
  const passed = new Promise<void>((resolve) => (pass = resolve));
  const end = () => {
    isOver = true;
    clearTimeout(timer);
  };
  const moveTo = (time: number) => {
    if (isOver) return;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        end();
        pass();
      },
      Math.max(0, time - performance.now()),
    );
  };
  moveTo(until);
  return { passed, isOver: () => isOver, moveTo, end };
}

function resumeLocation(locator: string | null, format: LibraryBook["format"]): number | string | null {
  if (!locator) return null;
  if (format === "pdf") {
    const page = Number(locator);
    return Number.isFinite(page) && page >= 1 ? page : null;
  }
  return locator;
}

// What the server says when it has the book, or the version of a document, without its file.
const FILE_IS_GONE = ["Book file not found.", "Version file not found."];

function isFileMissing(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && FILE_IS_GONE.includes(serverSentence(err) ?? "");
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
  const profileId = useActiveProfileId();
  const loadedBookId = useReaderStore((s) => s.loadedBookId);
  const loadedFile = useReaderStore((s) => s.loadedFile);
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

  const [opened, setOpened] = useState<{ id: string; file: File; isOwnPlace: boolean; askedAt: number } | null>(null);
  const isOpen = bookId !== undefined && opened?.id === bookId && loadedBookId === bookId;
  const asked = useRef<{ run: string; at: number; answer: Promise<ToOpen | null> } | null>(null);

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
  }, [library.data, bookId, offlineBook, profileId, directBook.data]);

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
    // An answer is for one opening. The book may have been read on since, here or on another device.
    if (!needsHydrate || asked.current?.run !== run) asked.current = null;
    if (!needsHydrate || !bookId || isMedia) return;

    let cancelled = false;
    const settle = (next: HydrateStatus) => {
      if (!cancelled) setSettled({ run, status: next });
    };

    async function openFileThatIsHere(id: string): Promise<boolean> {
      const record = await getOfflineBook(id);
      if (cancelled) return false;
      const { loadedBookId, loadedFile, loadedVersionId } = useReaderStore.getState();
      const book = record?.book ?? cachedLibraryRow(queryClient, profileId, id);
      if (!book) return false;
      const format = book.format as Format;
      if (record) setOfflineBook(record.book);
      if (!asked.current) {
        asked.current = {
          run,
          at: Date.now(),
          answer: openFromHere({
            book,
            downloaded: record && { file: offlineRecordToFile(record), versionId: record.versionId ?? null },
            loaded: loadedBookId === id && loadedFile ? { file: loadedFile, versionId: loadedVersionId } : null,
            profileId,
            until: until?.current ?? performance.now() + SERVER_WAIT_MS,
            onProgress: (fraction) => {
              if (asked.current?.run === run) setProgress(fraction);
            },
          }),
        };
      }
      const { at: askedAt } = asked.current;
      const answer = await asked.current.answer;
      if (cancelled || !answer) return false;
      setOpened({ id, file: answer.file, isOwnPlace: answer.isOwnPlace, askedAt });
      setLoadedBook(answer.file, format, id, profileId, resumeLocation(answer.locator, format), answer.versionId);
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
      try {
        const isDocument = found.source === "latex";
        const own = await getLocalProgress(found.id, profileId);
        const askedAt = Date.now();
        const place = await placeOnServer(found.id, own, isDocument).catch((err: unknown) => {
          if (isDocument) throw err;
          return null;
        });
        if (cancelled) return;
        const file = await fetchVersion(found, place?.versionId ?? null, (fraction) => {
          if (!cancelled) setProgress(fraction);
        });
        if (cancelled) return;
        const locator = place ? place.locator : own?.pending ? own.locator : found.locator;
        setOpened({ id: found.id, file, isOwnPlace: place === null, askedAt });
        const initialLocation = resumeLocation(locator, found.format);
        setLoadedBook(file, found.format as Format, found.id, profileId, initialLocation, place?.versionId);
      } catch (err) {
        if (!cancelled) {
          setProgress(null);
          settle(isFileMissing(err) ? "file-missing" : "error");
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
    needsDirectFetch,
    directBook.data,
    directBook.isPending,
    directBook.isFetching,
  ]);

  const retry = useCallback(() => {
    if (library.isError) void library.refetch();
    setAttempt((a) => a + 1);
  }, [library]);

  const isAsOpened = isOpen && opened.file === loadedFile;
  const isOwnPlace = isAsOpened && opened.isOwnPlace;
  const askedAt = isAsOpened && !opened.isOwnPlace ? opened.askedAt : null;
  return { status, progress, book, isOpen, isOwnPlace, askedAt, retry };
}
