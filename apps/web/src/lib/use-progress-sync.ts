import { useCallback, useEffect, useRef } from "react";
import type { LibraryBook } from "@ebook-reader/shared";

import { useReaderStore, type ReaderLocation } from "../store/reader-store";
import { ApiError } from "./api-client";
import { useAuthStore } from "./auth";
import { fetchBookVersions, updateProgress } from "./library-api";
import {
  deleteLocalProgress,
  laterPage,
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
}

// Nothing is sent for a book this reader hasn't opened yet: it may still be loaded from before, at an old place. One that
// opened at its own place, without the server's word, is sent from the first page turn on.
export function useProgressSync({ isOpen, isOwnPlace }: { isOpen: boolean; isOwnPlace: boolean }) {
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
    void putLocalProgress(p.bookId, {
      progress: p.fraction,
      locator: p.locator,
      updatedAt,
      profileId: p.profileId,
      versionId: p.versionId,
    });
    void updateProgress(p.bookId, p.fraction, p.locator, p.profileId ?? undefined, p.versionId, { keepalive: exit })
      .then(() => markLocalProgressSynced(p.bookId, p.profileId, updatedAt))
      .catch(() => {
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
      opening.current = { bookId, place: cfi === null ? place : null, turned: !isOwnPlace };
    if (!opening.current.turned) {
      if (opening.current.place === place) return;
      opening.current.turned = opening.current.place !== null || (cfi !== null && isAfter(locator ?? "", cfi));
    }

    const signature = `${bookId}|${locator ?? ""}|${fraction.toFixed(4)}|${versionId ?? ""}`;
    if (signature === lastSent.current) {
      pending.current = null;
      return;
    }

    pending.current = { bookId, profileId, fraction, locator, versionId, place, signature };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(false), DEBOUNCE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [bookId, profileId, fraction, location, initialLocation, versionId, isOpen, isOwnPlace, flush]);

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
  const versioned = new Set(rows.filter((r) => r.source === "latex").map((r) => r.id));
  let sent = false;
  for (const place of await listPendingProgress()) {
    if (await sendPendingPlace(place, versioned.has(place.id))) sent = true;
  }
  // The list on the screen is from before.
  if (sent)
    void queryClient.invalidateQueries({ queryKey: libraryProfileKey(useAuthStore.getState().activeProfileId) });
}

// A document that was opened without a network can't say which version it is. When there is only one, it is that one.
async function onlyVersionOf(id: string): Promise<string | null> {
  const { versions } = await fetchBookVersions(id);
  return versions.length === 1 ? (versions[0]?.id ?? null) : null;
}

// Sends a place that is on this device only, with the time it was read. The server keeps whichever was read later, and
// its answer is the place here too, except for a page that is only here (`laterPage`). Null when it can't be reached.
export async function sendPendingPlace(
  place: LocalProgress & { id: string },
  versioned: boolean,
): Promise<{ onServer: LibraryBook; page: string | null } | null> {
  const { id, progress, updatedAt, profileId } = place;
  const reader = profileId ?? useAuthStore.getState().activeProfileId ?? undefined;
  try {
    const versionId = place.versionId ?? (versioned ? await onlyVersionOf(id) : null);
    const locator = versioned && versionId === null ? null : place.locator;
    const readAt = new Date(updatedAt).toISOString();
    const onServer = await updateProgress(id, progress, locator, reader, versionId, { readAt });
    // The server puts its own time on a reading that is still to come by its clock.
    const taken = Math.min(updatedAt, Date.parse(onServer.lastReadAt ?? readAt));
    const own: LocalProgress = {
      progress: onServer.progress,
      locator: place.locator,
      updatedAt: taken,
      profileId,
      versionId,
    };
    const page = laterPage(own, onServer);
    await markLocalProgressSynced(id, profileId, updatedAt, { ...own, locator: page });
    return { onServer, page };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) await deleteLocalProgress(id, profileId);
    return null;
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
