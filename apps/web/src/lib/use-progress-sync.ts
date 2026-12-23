import { useCallback, useEffect, useRef } from "react";
import type { LibraryBook } from "@ebook-reader/shared";

import { useReaderStore, type ReaderLocation } from "../store/reader-store";
import { ApiError } from "./api-client";
import { useAuthStore } from "./auth";
import { isStillRead, versionOfCopy } from "./document-version";
import { fetchBookVersions, updateProgress } from "./library-api";
import {
  deleteLocalProgress,
  listPendingProgress,
  markLocalProgressSynced,
  putLocalProgress,
  type LocalProgress,
} from "./offline-store";
import { queryClient } from "./query-client";
import { libraryProfileKey } from "./use-library";

const DEBOUNCE_MS = 1200;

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
  /** Nobody has said yet whether the version on the screen is still read. */
  isUnsure: boolean;
}

// Nothing is sent for a book this reader hasn't opened yet: it may still be loaded from before, at an old place. One that
// opened at its own place, without the server's word, is sent from the first page turn on.
export function useProgressSync({
  isOpen,
  isOwnPlace,
  book,
}: {
  isOpen: boolean;
  isOwnPlace: boolean;
  book: LibraryBook | null;
}) {
  const isUnsure = isOwnPlace && book?.source === "latex";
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
      return;
    }
    lastSent.current = p.signature;
    const updatedAt = Date.now();
    const place = {
      progress: p.fraction,
      locator: p.locator,
      updatedAt,
      profileId: p.profileId,
      versionId: p.versionId,
    };
    void putLocalProgress(p.bookId, place, { onlyForItsCopy: p.isUnsure });
    const send = async () => {
      if (p.isUnsure && !(await isInVersionStillRead(p.bookId, p.versionId))) return;
      if (lastSent.current !== p.signature) return;
      const reader = p.profileId ?? undefined;
      // The answer about the versions may have taken long, and another device may have read on meanwhile.
      const readAt = p.isUnsure ? new Date(updatedAt).toISOString() : undefined;
      const onServer = await updateProgress(p.bookId, p.fraction, p.locator, reader, p.versionId, {
        keepalive: exit,
        readAt,
      });
      await markLocalProgressSynced(p.bookId, p.profileId, updatedAt, onServer);
    };
    send().catch(() => {
      // Offline / server down: the local record stays pending and is sent later, with the time it was read.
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
    if (!isOwnPlace) opening.current.turned = true;
    if (!opening.current.turned) {
      if (opening.current.place === place) return;
      opening.current.turned = opening.current.place !== null || (cfi !== null && isAfter(locator ?? "", cfi));
    }

    const signature = `${bookId}|${locator ?? ""}|${fraction.toFixed(4)}|${versionId ?? ""}`;
    if (signature === lastSent.current) {
      pending.current = null;
      return;
    }

    pending.current = { bookId, profileId, fraction, locator, versionId, place, signature, isUnsure };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(false), DEBOUNCE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [bookId, profileId, fraction, location, initialLocation, versionId, isOpen, isOwnPlace, isUnsure, flush]);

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
  let sent = false;
  for (const place of await listPendingProgress()) {
    try {
      if (await sendPendingPlace(place, documents.has(place.id))) sent = true;
    } catch {
      // It stays pending.
    }
  }
  // The list on the screen is from before.
  if (sent)
    void queryClient.invalidateQueries({ queryKey: libraryProfileKey(useAuthStore.getState().activeProfileId) });
}

async function isInVersionStillRead(id: string, versionId: string | null): Promise<boolean> {
  return isStillRead(versionId, await fetchBookVersions(id));
}

/**
 * Sends a place that is on this device only, with the time it was read. The server keeps whichever was read later, and
 * its answer is the place here too. Null for a document's page in a version that isn't read any more: it isn't sent.
 * Throws when the server can't be reached.
 */
export async function sendPendingPlace(
  place: LocalProgress & { id: string },
  isDocument: boolean,
): Promise<LibraryBook | null> {
  const { id, progress, locator, updatedAt, profileId } = place;
  const reader = profileId ?? useAuthStore.getState().activeProfileId ?? undefined;
  try {
    let versionId: string | null = null;
    if (isDocument) {
      const versions = await fetchBookVersions(id);
      versionId = place.versionId ?? (await versionOfCopy(id, versions));
      if (!isStillRead(versionId, versions)) return null;
    }
    const readAt = new Date(updatedAt).toISOString();
    const onServer = await updateProgress(id, progress, locator, reader, versionId, { readAt });
    await markLocalProgressSynced(id, profileId, updatedAt, onServer);
    return onServer;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) await deleteLocalProgress(id, profileId);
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
