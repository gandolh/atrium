import { useCallback, useEffect, useRef } from "react";
import type { LibraryBook } from "@ebook-reader/shared";
import type { Query } from "@tanstack/react-query";

import { useReaderStore, type ReaderLocation } from "../store/reader-store";
import { ApiError } from "./api-client";
import { useAuthStore } from "./auth";
import { isStillRead, versionOfCopy } from "./document-version";
import { fetchBookVersions, updateProgress } from "./library-api";
import {
  deleteLocalProgress,
  listPendingProgress,
  markLocalProgressSynced,
  pageTurnAhead,
  putLocalProgress,
  type LocalProgress,
  type PageTurn,
} from "./offline-store";
import { queryClient } from "./query-client";
import { libraryProfileKey } from "./use-library";

const DEBOUNCE_MS = 1200;

// An answer about the versions that takes longer than this may be older than a page read on another device.
const LONG_WAIT_MS = 3000;

function serializeLocator(location: ReaderLocation): string | null {
  if (location === null) return null;
  return typeof location === "number" ? String(location) : location;
}

function stepsOf(cfi: string): number[] {
  return (cfi.replace(/\[[^\]]*\]/g, "").match(/\d+/g) ?? []).map(Number);
}

/** Whether an EPUB place comes later in the book than another. */
function isAfter(cfi: string, other: string): boolean {
  const steps = stepsOf(cfi);
  const others = stepsOf(other);
  const differs = steps.findIndex((step, i) => step !== others[i]);
  return differs !== -1 && (steps[differs] ?? 0) > (others[differs] ?? -1);
}

interface PendingWrite {
  bookId: string;
  profileId: string | null;
  fraction: number;
  locator: string | null;
  versionId: string | null;
  place: string;
  signature: string;
  isDocument: boolean;
  /** Nobody has said yet whether the version on the screen is still read. */
  isUnsure: boolean;
  /** The time it goes with, when no page was turned yet. Null for now. */
  openingAt: number | null;
}

interface PageInMemory extends LocalProgress {
  id: string;
  isDocument: boolean;
  /** Which page turn of this browser it is, once the browser has counted it. */
  pageTurn: PageTurn | null;
}

// The last page of each book and reader, until it is kept in this browser or sent. It stays longer only when it can't be
// kept, because the copy is another version by now, and the server is away too. Closing the tab loses it then.
const inMemory = new Map<string, PageInMemory>();

function readerAndBook(page: PageInMemory): string {
  return `${page.profileId ?? ""}|${page.id}`;
}

function forget(page: PageInMemory): void {
  if (inMemory.get(readerAndBook(page)) === page) inMemory.delete(readerAndBook(page));
}

let sendingFromMemory: Promise<void> | null = null;

function sendFromMemory(): Promise<void> {
  sendingFromMemory ??= doSendFromMemory().finally(() => {
    sendingFromMemory = null;
  });
  return sendingFromMemory;
}

async function doSendFromMemory(): Promise<void> {
  for (const page of [...inMemory.values()]) {
    const { id, progress, locator, updatedAt, profileId, versionId = null, isDocument, pageTurn } = page;
    try {
      if (!isDocument || (await isInVersionStillRead(id, versionId))) {
        const readAt = new Date(updatedAt).toISOString();
        const to = { readAt, pageTurn };
        const onServer = await updateProgress(id, progress, locator, profileId ?? undefined, versionId, to);
        await takeIntoLists(onServer, profileId);
      }
      forget(page);
    } catch (err) {
      if (isGone(err)) forget(page);
    }
  }
}

window.addEventListener("online", () => void sendFromMemory());

function isGone(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

// A list that is on its way was asked for before the answer that is taken now, and may have the place from before it: it
// is dropped, its first fetch too. The lists that are kept take the book's row from the answer, each in its own order
// and with the time it came: Home hands a list with a new time to the places kept here. No list is fetched for it. Only
// a list that was dropped while it is drawn is asked for again, or nobody would. So this comes before the place here is
// marked as sent.
async function takeIntoLists(onServer: LibraryBook, profileId: string | null): Promise<void> {
  const queryKey = libraryProfileKey(profileId ?? useAuthStore.getState().activeProfileId);
  const isOnItsWay = (list: Query) => list.state.fetchStatus !== "idle";
  const dropped = queryClient.getQueryCache().findAll({ queryKey, predicate: isOnItsWay });
  await queryClient.cancelQueries({ queryKey });
  for (const [list, rows] of queryClient.getQueriesData<LibraryBook[]>({ queryKey })) {
    if (!rows?.some((row) => row.id === onServer.id)) continue;
    const withAnswer = rows.map((row) => (row.id === onServer.id ? onServer : row));
    queryClient.setQueryData(list, withAnswer, { updatedAt: queryClient.getQueryState(list)?.dataUpdatedAt });
  }
  void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
  void queryClient.refetchQueries({ queryKey, type: "active", predicate: (list) => dropped.includes(list) });
}

// Nothing is sent for a book this reader hasn't opened yet: it may still be loaded from before, at an old place. One that
// opened at its own place, without the server's word, is sent from the first page turn on.
//
// The place that a book opened at counts as read now, with one exception: of a pair it goes with the time at which the
// server was asked for it, as in `routes/read.tsx`. So a page turned on another device since stays the server's.
export function useProgressSync({
  isOpen,
  isOwnPlace,
  askedAt,
  book,
}: {
  isOpen: boolean;
  isOwnPlace: boolean;
  askedAt: number | null;
  book: LibraryBook | null;
}) {
  const isDocument = book?.source === "latex";
  const isUnsure = isOwnPlace && isDocument;
  const isOneOfPair = book !== null && (book.convertedFrom !== null || book.convertedTo !== null);
  const openingAt = isOneOfPair ? askedAt : null;
  const bookId = useReaderStore((s) => s.loadedBookId);
  const profileId = useReaderStore((s) => s.loadedProfileId);
  const fraction = useReaderStore((s) => s.progressFraction);
  const location = useReaderStore((s) => s.currentLocation);
  const initialLocation = useReaderStore((s) => s.initialLocation);
  const versionId = useReaderStore((s) => s.loadedVersionId);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<string | null>(null);
  const pending = useRef<PendingWrite | null>(null);
  const opening = useRef<{ bookId: string; place: string | null; turned: boolean } | null>(null);

  const flush = useCallback((exit: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p || p.signature === lastSent.current) return;
    if (opening.current && !opening.current.turned) {
      opening.current.place = p.place;
      if (p.openingAt === null) return;
    }
    lastSent.current = p.signature;
    const updatedAt = p.openingAt ?? Date.now();
    const askedVersionsAt = performance.now();
    const place = {
      progress: p.fraction,
      locator: p.locator,
      updatedAt,
      profileId: p.profileId,
      versionId: p.versionId,
    };
    const page: PageInMemory = { ...place, id: p.bookId, isDocument: p.isDocument, pageTurn: null };
    inMemory.set(readerAndBook(page), page);
    // The write on the way out can't wait until the page is kept and counted: it goes with the count that was held
    // back for it, or with none, and the page is kept with that one.
    const ahead = exit ? pageTurnAhead() : null;
    const counted = putLocalProgress(p.bookId, place, { onlyForItsCopy: p.isUnsure, ahead }).then((kept) => {
      page.pageTurn = kept.pageTurn;
      if (kept.isKept) forget(page);
      return kept.pageTurn;
    });
    const send = async () => {
      if (p.isUnsure && !(await isInVersionStillRead(p.bookId, p.versionId))) return forget(page);
      if (lastSent.current !== p.signature) return;
      const pageTurn = exit ? ahead : await counted;
      const reader = p.profileId ?? undefined;
      // The answer about the versions may have taken long, and another device may have read on meanwhile. After a quick
      // one the page is read now, whatever the phone's clock says.
      const isLate = performance.now() - askedVersionsAt > LONG_WAIT_MS;
      const readAt = isLate || p.openingAt !== null ? new Date(updatedAt).toISOString() : undefined;
      const onServer = await updateProgress(p.bookId, p.fraction, p.locator, reader, p.versionId, {
        keepalive: exit,
        readAt,
        pageTurn,
      });
      forget(page);
      await takeIntoLists(onServer, p.profileId);
      // The count that the page is kept with, also when it went without one on the way out.
      await markLocalProgressSynced(p.bookId, p.profileId, updatedAt, await counted, onServer);
    };
    send().catch((err: unknown) => {
      // Offline / server down: the local record stays pending and is sent later, with the time it was read.
      if (isGone(err)) forget(page);
    });
  }, []);

  useEffect(() => {
    if (!isOpen || !bookId || fraction === null) return;
    const locator = serializeLocator(location);
    const place = locator ?? "";
    // While an EPUB is laid out it shows pages that begin at or before its place. Where it first stands still is where it
    // opened, unless it is past that place already.
    const cfi = typeof location === "string" && typeof initialLocation === "string" ? initialLocation : null;
    if (opening.current?.bookId !== bookId)
      opening.current = { bookId, place: cfi === null ? place : null, turned: false };
    // The server said where, or the reader picked another version since.
    if (!isOwnPlace && openingAt === null) opening.current.turned = true;
    if (!opening.current.turned && opening.current.place !== place)
      opening.current.turned = opening.current.place !== null || (cfi !== null && isAfter(locator ?? "", cfi));
    const isAsOpened = !opening.current.turned;
    if (isAsOpened && isOwnPlace && opening.current.place === place) return;

    const signature = `${bookId}|${locator ?? ""}|${fraction.toFixed(4)}|${versionId ?? ""}`;
    if (signature === lastSent.current) {
      pending.current = null;
      return;
    }

    pending.current = {
      bookId,
      profileId,
      fraction,
      locator,
      versionId,
      place,
      signature,
      isDocument,
      isUnsure,
      openingAt: isAsOpened ? openingAt : null,
    };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(false), DEBOUNCE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [
    bookId,
    profileId,
    fraction,
    location,
    initialLocation,
    versionId,
    isOpen,
    isOwnPlace,
    openingAt,
    isDocument,
    isUnsure,
    flush,
  ]);

  useEffect(() => {
    return () => flush(true);
  }, [bookId, versionId, flush]);

  // The page itself going away. No React cleanup runs when a tab closes, so
  // listen for it, once. Same `pagehide`/`visibilitychange` pair as
  // `lib/preferences.ts`: `pagehide` is the reliable one on mobile Safari.
  useEffect(() => {
    const onPageHide = () => flush(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush(true);
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flush]);
}

let flushInFlight: Promise<void> | null = null;

export function flushPendingProgress(rows: LibraryBook[]): Promise<void> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = doFlushPendingProgress(rows).finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

async function doFlushPendingProgress(rows: LibraryBook[]): Promise<void> {
  const documents = new Set(rows.filter((r) => r.source === "latex").map((r) => r.id));
  for (const place of await listPendingProgress()) {
    try {
      await sendPendingPlace(place, documents.has(place.id));
    } catch {
      // It stays pending.
    }
  }
  await sendFromMemory();
}

async function isInVersionStillRead(id: string, versionId: string | null): Promise<boolean> {
  return isStillRead(versionId, await fetchBookVersions(id));
}

/**
 * Sends a place that is on this device only, with the time it was read and the count it was given. The server keeps
 * whichever was read later, or the later page turn of this browser, and its answer is the place here too. Null for a
 * document's page in a version that isn't read any more: it isn't sent. Throws when the server can't be reached.
 */
export async function sendPendingPlace(
  place: LocalProgress & { id: string; pageTurn: PageTurn | null },
  isDocument: boolean,
): Promise<LibraryBook | null> {
  const { id, progress, locator, updatedAt, profileId, pageTurn } = place;
  const reader = profileId ?? useAuthStore.getState().activeProfileId ?? undefined;
  try {
    let versionId: string | null = null;
    if (isDocument) {
      const versions = await fetchBookVersions(id);
      versionId = place.versionId ?? (await versionOfCopy(id, versions));
      if (!isStillRead(versionId, versions)) return null;
    }
    const readAt = new Date(updatedAt).toISOString();
    const onServer = await updateProgress(id, progress, locator, reader, versionId, { readAt, pageTurn });
    await takeIntoLists(onServer, profileId);
    await markLocalProgressSynced(id, profileId, updatedAt, pageTurn, onServer);
    return onServer;
  } catch (err) {
    if (isGone(err)) await deleteLocalProgress(id, profileId);
    throw err;
  }
}

// An empty list is one that hasn't loaded yet: it can't say which of the books have versions.
export function useReconnectProgressSync(rows: LibraryBook[], isOffline: boolean): void {
  useEffect(() => {
    if (rows.length === 0 || isOffline) return;
    void flushPendingProgress(rows);
    const onOnline = () => void flushPendingProgress(rows);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [rows, isOffline]);
}
