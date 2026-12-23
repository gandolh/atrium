import { useCallback, useEffect, useRef, useState } from "react";

import { usePlaybackStore, type PlaybackItem } from "../store/playback-store";
import { useMediaProgress } from "./use-media-progress";

export interface PlaybackElementBinding<T extends HTMLMediaElement> {
  mediaRef: React.RefObject<T | null>;
  handlers: {
    onLoadedMetadata: () => void;
    onTimeUpdate: () => void;
    onPause: () => void;
    onPlay: () => void;
    onSeeked: () => void;
    onEnded: () => void;
    onError: () => void;
  };
}

function handoffPositionFor(item: PlaybackItem, profileId: string | null): number {
  const state = usePlaybackStore.getState();
  return state.item?.id === item.id && state.profileId === profileId ? state.currentTime : 0;
}

export function usePlaybackElement<T extends HTMLMediaElement>(
  item: PlaybackItem,
  profileId: string | null,
): PlaybackElementBinding<T> {
  const {
    mediaRef,
    onLoadedMetadata: progressLoadedMetadata,
    onTimeUpdate: progressTimeUpdate,
    onPause: progressPause,
  } = useMediaProgress<T>(item.id, item.locator, profileId);

  const playing = usePlaybackStore((s) => s.playing);
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const pendingSeek = usePlaybackStore((s) => s.pendingSeek);
  const reportPlaying = usePlaybackStore((s) => s.reportPlaying);
  const reportProgress = usePlaybackStore((s) => s.reportProgress);
  const clearPendingSeek = usePlaybackStore((s) => s.clearPendingSeek);
  const pause = usePlaybackStore((s) => s.pause);

  const [handoff] = useState(() => handoffPositionFor(item, profileId));
  const handoffAt = useRef(handoff);
  const [canPlay, setCanPlay] = useState(handoff <= 0.5);

  const report = useCallback(() => {
    const el = mediaRef.current;
    if (el) reportProgress(el.currentTime, el.duration);
  }, [mediaRef, reportProgress]);

  const onLoadedMetadata = useCallback(() => {
    progressLoadedMetadata();
    const el = mediaRef.current;
    const at = handoffAt.current;
    handoffAt.current = 0;
    if (el && at > 0.5) {
      if (!Number.isFinite(el.duration) || at < el.duration) {
        try {
          el.currentTime = at;
        } catch {
          /* seeking can throw before the element is ready — keep going. */
        }
      }
    }
    setCanPlay(true);
    report();
  }, [mediaRef, progressLoadedMetadata, report]);

  const onTimeUpdate = useCallback(() => {
    progressTimeUpdate();
    report();
  }, [progressTimeUpdate, report]);

  const onPause = useCallback(() => {
    progressPause();
    reportPlaying(false);
  }, [progressPause, reportPlaying]);

  const onPlay = useCallback(() => reportPlaying(true), [reportPlaying]);
  const onSeeked = useCallback(() => report(), [report]);
  const onEnded = useCallback(() => {
    progressPause();
    reportPlaying(false);
  }, [progressPause, reportPlaying]);
  const onError = useCallback(() => reportPlaying(false), [reportPlaying]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (playing) {
      if (!canPlay) return;
      const started = el.play() as Promise<void> | undefined;
      if (started) void started.catch(() => pause());
    } else {
      el.pause();
    }
  }, [playing, canPlay, mediaRef, pause]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
  }, [volume, muted, mediaRef]);

  useEffect(() => {
    if (!pendingSeek) return;
    const el = mediaRef.current;
    if (!el) return;
    if (!Number.isFinite(el.duration) || el.duration <= 0) {
      handoffAt.current = pendingSeek.time;
      clearPendingSeek(pendingSeek.nonce);
      return;
    }
    try {
      el.currentTime = pendingSeek.time;
    } catch {
      /* ignore — the store keeps the requested position for the UI. */
    }
    clearPendingSeek(pendingSeek.nonce);
  }, [pendingSeek, mediaRef, clearPendingSeek]);

  return {
    mediaRef,
    handlers: { onLoadedMetadata, onTimeUpdate, onPause, onPlay, onSeeked, onEnded, onError },
  };
}
