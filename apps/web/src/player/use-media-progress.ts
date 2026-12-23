import { useCallback, useEffect, useRef } from "react";

import { ApiError } from "../lib/api-client";
import { updateProgress } from "../lib/library-api";
import { usePlaybackStore } from "../store/playback-store";

const THROTTLE_MS = 5000;
const MIN_RESUME_DURATION_S = 10 * 60;

interface Snapshot {
  currentTime: number;
  duration: number;
  profileId: string | null;
}

export interface MediaProgressHandlers<T extends HTMLMediaElement> {
  mediaRef: React.RefObject<T | null>;
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onPause: () => void;
}

export function useMediaProgress<T extends HTMLMediaElement>(
  bookId: string,
  resumeLocator: string | null,
): MediaProgressHandlers<T> {
  const mediaRef = useRef<T | null>(null);
  const lastSentAt = useRef(0);
  const lastSignature = useRef<string | null>(null);
  const lastSnapshot = useRef<Snapshot | null>(null);
  const refused = useRef(false);

  const send = useCallback(
    (snapshot: Snapshot | null) => {
      if (!snapshot || refused.current) return;
      const { currentTime, duration, profileId } = snapshot;
      if (!Number.isFinite(duration) || duration <= 0) return;
      const progress = Math.min(Math.max(currentTime / duration, 0), 1);
      const locator = String(currentTime);
      const signature = `${locator}|${progress.toFixed(4)}`;
      if (signature === lastSignature.current) return;
      lastSignature.current = signature;
      void updateProgress(bookId, progress, locator, profileId ?? undefined).catch((err: unknown) => {
        refused.current = err instanceof ApiError && err.status === 404;
      });
    },
    [bookId],
  );

  const snapshot = useCallback((): Snapshot | null => {
    const el = mediaRef.current;
    if (!el) return null;
    const { profileId } = usePlaybackStore.getState();
    const snap = { currentTime: el.currentTime, duration: el.duration, profileId };
    lastSnapshot.current = snap;
    return snap;
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const el = mediaRef.current;
    if (!el || !resumeLocator) return;
    if (!Number.isFinite(el.duration) || el.duration < MIN_RESUME_DURATION_S) return;
    const seconds = Number(resumeLocator);
    if (Number.isFinite(seconds) && seconds > 0 && seconds < el.duration) {
      try {
        el.currentTime = seconds;
      } catch {
        /* seeking can throw on some elements before they're ready — ignore. */
      }
    }
  }, [resumeLocator]);

  const onTimeUpdate = useCallback(() => {
    const snap = snapshot();
    const now = Date.now();
    if (now - lastSentAt.current < THROTTLE_MS) return;
    lastSentAt.current = now;
    send(snap);
  }, [send, snapshot]);

  const onPause = useCallback(() => send(snapshot()), [send, snapshot]);

  // Final flush on tab hide (mobile Safari may never fire a clean unload) and on
  // SPA unmount (navigating away without a page reload). By cleanup time React
  // has nulled `mediaRef.current`, so fall back to the last snapshot; the dedupe
  // in `send` keeps this from double-PATCHing a position already sent on pause.
  useEffect(() => {
    const flush = () => send(snapshot() ?? lastSnapshot.current);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [send, snapshot]);

  return { mediaRef, onLoadedMetadata, onTimeUpdate, onPause };
}
