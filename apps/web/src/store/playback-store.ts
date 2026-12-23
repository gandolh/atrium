import { create } from "zustand";
import type { FileType, LibraryBook } from "@ebook-reader/shared";

export type PlaybackMediaKind = "audio" | "video";

export type PlaybackOutput = "dock" | "surface";

export interface PlaybackItem {
  id: string;
  title: string;
  author: string | null;
  kind: PlaybackMediaKind;
  format: FileType;
  hasCover: boolean;
  coverVersion: number | null;
  durationSeconds: number | null;
  locator: string | null;
}

export interface PlaybackState {
  item: PlaybackItem | null;
  profileId: string | null;
  output: PlaybackOutput;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  pendingSeek: { time: number; nonce: number } | null;

  /** The place is kept for `profileId`, whoever has the item open. */
  load: (
    item: PlaybackItem,
    profileId: string | null,
    options?: { autoplay?: boolean; output?: PlaybackOutput },
  ) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  reportPlaying: (playing: boolean) => void;
  reportProgress: (currentTime: number, duration: number) => void;
  seek: (time: number) => void;
  nudge: (deltaSeconds: number) => void;
  clearPendingSeek: (nonce: number) => void;
  releaseSurface: (itemId: string) => void;
  setVolume: (volume: number) => void;
  toggleMuted: () => void;
  stop: () => void;
}

let seekNonce = 0;

function clampTime(time: number, duration: number): number {
  const upper = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  return Math.min(Math.max(time, 0), upper);
}

const initialState = {
  item: null as PlaybackItem | null,
  profileId: null as string | null,
  output: "dock" as PlaybackOutput,
  playing: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  muted: false,
  pendingSeek: null as { time: number; nonce: number } | null,
};

export const usePlaybackStore = create<PlaybackState>((set) => ({
  ...initialState,

  load: (item, profileId, options = {}) =>
    set((state) => {
      const same = state.item?.id === item.id && state.profileId === profileId;
      if (same) {
        return { item, output: options.output ?? state.output };
      }
      return {
        item,
        profileId,
        output: options.output ?? "dock",
        playing: options.autoplay ?? false,
        currentTime: 0,
        duration: item.durationSeconds ?? 0,
        pendingSeek: null,
      };
    }),

  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),
  toggle: () => set((state) => ({ playing: !state.playing })),
  reportPlaying: (playing) => set({ playing }),

  reportProgress: (currentTime, duration) =>
    set((state) => ({
      currentTime,
      duration: Number.isFinite(duration) && duration > 0 ? duration : state.duration,
    })),

  seek: (time) =>
    set((state) => {
      const target = clampTime(time, state.duration);
      return { currentTime: target, pendingSeek: { time: target, nonce: ++seekNonce } };
    }),

  nudge: (deltaSeconds) =>
    set((state) => {
      const target = clampTime(state.currentTime + deltaSeconds, state.duration);
      return { currentTime: target, pendingSeek: { time: target, nonce: ++seekNonce } };
    }),

  clearPendingSeek: (nonce) =>
    set((state) => (state.pendingSeek && state.pendingSeek.nonce === nonce ? { pendingSeek: null } : {})),

  releaseSurface: (itemId) =>
    set((state) => (state.item?.id === itemId && state.output === "surface" ? { output: "dock" } : {})),

  setVolume: (volume) => set({ volume: Math.min(Math.max(volume, 0), 1), muted: false }),
  toggleMuted: () => set((state) => ({ muted: !state.muted })),

  stop: () => set({ ...initialState }),
}));

export function playbackItemFromBook(book: LibraryBook): PlaybackItem | null {
  const kind = book.kind ?? "book";
  if (kind !== "audio" && kind !== "video") return null;
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    kind,
    format: book.format,
    hasCover: book.hasCover,
    coverVersion: book.coverVersion,
    durationSeconds: book.durationSeconds,
    locator: book.locator,
  };
}
