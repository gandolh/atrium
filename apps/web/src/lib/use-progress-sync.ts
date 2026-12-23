import { useCallback, useEffect, useRef } from "react";
import type { LibraryBook } from "@ebook-reader/shared";

import { useReaderStore, type ReaderLocation } from "../store/reader-store";
import { ApiError } from "./api-client";
import { useAuthStore } from "./auth";
import { updateProgress } from "./library-api";
import { deleteLocalProgress, listPendingProgress, markLocalProgressSynced, putLocalProgress } from "./offline-store";

const DEBOUNCE_MS = 1200;

const FRACTION_EPSILON = 1e-4;

function serializeLocator(location: ReaderLocation): string | null {
  if (location === null) return null;
  return typeof location === "number" ? String(location) : location;
}

interface PendingWrite {
  bookId: string;
  profileId: string | null;
  fraction: number;
  locator: string | null;
  versionId: string | null;
  signature: string;
}

export function useProgressSync() {
  const bookId = useReaderStore((s) => s.loadedBookId);
  const profileId = useReaderStore((s) => s.loadedProfileId);
  const fraction = useReaderStore((s) => s.progressFraction);
  const location = useReaderStore((s) => s.currentLocation);
  const versionId = useReaderStore((s) => s.loadedVersionId);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<string | null>(null);
  const pending = useRef<PendingWrite | null>(null);

  const flush = useCallback((exit: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p || p.signature === lastSent.current) return;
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
        // Offline / server down: the local record stays pending and is pushed
        // once on reconnect (last-write-wins).
      });
  }, []);

  useEffect(() => {
    if (!bookId || fraction === null) return;
    const locator = serializeLocator(location);
    const signature = `${bookId}|${locator ?? ""}|${fraction.toFixed(4)}|${versionId ?? ""}`;
    if (signature === lastSent.current) {
      pending.current = null;
      return;
    }

    pending.current = { bookId, profileId, fraction, locator, versionId, signature };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(false), DEBOUNCE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [bookId, profileId, fraction, location, versionId, flush]);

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
  const pending = await listPendingProgress();
  if (pending.length === 0) return;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const activeProfileId = useAuthStore.getState().activeProfileId;
  for (const p of pending) {
    const targetProfileId = p.profileId ?? activeProfileId;
    const belongsToActiveProfile = targetProfileId === activeProfileId;
    const row = belongsToActiveProfile ? byId.get(p.id) : undefined;
    const alreadyOnServer =
      row != null && (row.locator ?? null) === p.locator && Math.abs(row.progress - p.progress) < FRACTION_EPSILON;
    if (alreadyOnServer) {
      await markLocalProgressSynced(p.id, p.profileId, p.updatedAt);
      continue;
    }
    try {
      const versioned = byId.get(p.id)?.source === "latex";
      const locator = p.versionId != null || !versioned ? p.locator : null;
      await updateProgress(p.id, p.progress, locator, targetProfileId ?? undefined, p.versionId ?? undefined);
      await markLocalProgressSynced(p.id, p.profileId, p.updatedAt);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        await deleteLocalProgress(p.id, p.profileId);
      }
    }
  }
}

export function useReconnectProgressSync(rows: LibraryBook[] | undefined, isOffline: boolean): void {
  useEffect(() => {
    if (!rows || isOffline) return;
    void flushPendingProgress(rows);
    const onOnline = () => void flushPendingProgress(rows);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [rows, isOffline]);
}
