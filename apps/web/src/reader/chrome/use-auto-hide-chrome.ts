import { useCallback, useEffect, useRef } from "react";

import { useReaderStore } from "../../store/reader-store";

const HIDE_DELAY_MS = 3000;

let hideTimer: ReturnType<typeof setTimeout> | null = null;

function clearHideTimer() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function scheduleHide(idleMs: number = HIDE_DELAY_MS) {
  clearHideTimer();
  hideTimer = setTimeout(() => {
    hideTimer = null;
    const store = useReaderStore.getState();
    if (store.chromeHoldCount === 0) store.setChromeVisible(false);
  }, idleMs);
}

export function useAutoHideChrome(options: { idleMs?: number; enabled?: boolean } = {}): () => void {
  const { idleMs = HIDE_DELAY_MS, enabled = true } = options;
  const setChromeVisible = useReaderStore((s) => s.setChromeVisible);
  const idleMsRef = useRef(idleMs);
  idleMsRef.current = idleMs;

  const reveal = useCallback(() => {
    useReaderStore.getState().setChromeVisible(true);
    scheduleHide(idleMsRef.current);
  }, []);

  useEffect(() => {
    setChromeVisible(true);
    if (!enabled) return;

    scheduleHide(idleMsRef.current);

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const events = coarse
      ? (["keydown", "focusin"] as const)
      : (["pointermove", "pointerdown", "keydown", "wheel", "focusin"] as const);
    for (const type of events) window.addEventListener(type, reveal, { passive: true });

    return () => {
      for (const type of events) window.removeEventListener(type, reveal);
      clearHideTimer();
      setChromeVisible(true);
    };
  }, [enabled, reveal, setChromeVisible]);

  return reveal;
}

export function useChromeToggle(): () => void {
  return useCallback(() => {
    const store = useReaderStore.getState();
    if (store.chromeVisible) {
      clearHideTimer();
      store.setChromeVisible(false);
    } else {
      store.setChromeVisible(true);
      scheduleHide();
    }
  }, []);
}

export function useChromeHold(active: boolean): void {
  const acquire = useReaderStore((s) => s.acquireChromeHold);
  const release = useReaderStore((s) => s.releaseChromeHold);

  useEffect(() => {
    if (!active) return;
    acquire();
    clearHideTimer();
    return () => {
      release();
      if (useReaderStore.getState().chromeHoldCount === 0) scheduleHide();
    };
  }, [active, acquire, release]);
}
