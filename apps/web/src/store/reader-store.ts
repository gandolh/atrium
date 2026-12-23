import { create } from "zustand";
import type { Format, Preferences } from "@ebook-reader/shared";

import { useAuthStore } from "../lib/auth";
import { getBootPreferences, initPreferencesSync, schedulePreferencesWrite } from "../lib/preferences";

export type Theme = "light" | "sepia" | "dark" | "system";

export type PageMode = "paged" | "scroll";

export type FontFace = "reading" | "ui";

export interface FontSettings {
  size: number;
  family: FontFace;
  lineSpacing: number;
  margins: number;
}

export type ReaderLocation = string | number | null;

export interface ReaderState {
  theme: Theme;
  fontSettings: FontSettings;
  currentLocation: ReaderLocation;
  chromeVisible: boolean;
  chromeHoldCount: number;
  pageMode: PageMode;
  tocSidebarOpen: boolean;
  loadedFile: File | null;
  loadedFormat: Format | null;
  loadedBookId: string | null;
  loadedProfileId: string | null;
  initialLocation: ReaderLocation;
  loadedVersionId: string | null;
  progressFraction: number | null;

  zoom: number;

  setTheme: (theme: Theme) => void;
  setFontSettings: (fontSettings: Partial<FontSettings>) => void;
  setCurrentLocation: (location: ReaderLocation) => void;
  setChromeVisible: (visible: boolean) => void;
  toggleChrome: () => void;
  acquireChromeHold: () => void;
  releaseChromeHold: () => void;
  setPageMode: (mode: PageMode) => void;
  togglePageMode: () => void;
  toggleTocSidebar: () => void;
  setLoadedFile: (file: File | null, format: Format | null) => void;
  setLoadedBook: (
    file: File,
    format: Format,
    bookId: string,
    initialLocation?: ReaderLocation,
    versionId?: string | null,
  ) => void;
  setLoadedVersionId: (versionId: string | null) => void;
  setProgressFraction: (fraction: number | null) => void;
  setZoom: (zoom: number) => void;
  clearLoadedBook: () => void;
}

export function openingLocation(state: Pick<ReaderState, "currentLocation" | "initialLocation">): ReaderLocation {
  return state.currentLocation ?? state.initialLocation;
}

const DEFAULT_FONT_SETTINGS: FontSettings = {
  size: 18,
  family: "reading",
  lineSpacing: 1.78,
  margins: 24,
};

function activeProfileId(): string | null {
  return useAuthStore.getState().activeProfileId;
}

function persistPreference(patch: Preferences): void {
  const id = activeProfileId();
  if (id) schedulePreferencesWrite(id, patch);
}

const bootProfileId = activeProfileId();
const bootPrefs = getBootPreferences(bootProfileId);

const initialState = {
  theme: bootPrefs.theme ?? "light",
  fontSettings: { ...DEFAULT_FONT_SETTINGS, ...bootPrefs.fontSettings },
  currentLocation: null as ReaderLocation,
  chromeVisible: true,
  chromeHoldCount: 0,
  pageMode: bootPrefs.pageMode ?? "paged",
  tocSidebarOpen: bootPrefs.tocSidebarOpen ?? false,
  loadedFile: null as File | null,
  loadedFormat: null as Format | null,
  loadedBookId: null as string | null,
  loadedProfileId: null as string | null,
  initialLocation: null as ReaderLocation,
  loadedVersionId: null as string | null,
  progressFraction: null as number | null,
  zoom: 1,
};

export const useReaderStore = create<ReaderState>((set) => ({
  ...initialState,

  setTheme: (theme) =>
    set(() => {
      persistPreference({ theme });
      return { theme };
    }),
  setFontSettings: (fontSettings) =>
    set((state) => {
      const merged = { ...state.fontSettings, ...fontSettings };
      persistPreference({ fontSettings: merged });
      return { fontSettings: merged };
    }),
  setCurrentLocation: (currentLocation) => set({ currentLocation }),
  setChromeVisible: (chromeVisible) => set({ chromeVisible }),
  toggleChrome: () => set((state) => ({ chromeVisible: !state.chromeVisible })),
  acquireChromeHold: () =>
    set((state) => ({
      chromeHoldCount: state.chromeHoldCount + 1,
      chromeVisible: true,
    })),
  releaseChromeHold: () => set((state) => ({ chromeHoldCount: Math.max(0, state.chromeHoldCount - 1) })),
  setPageMode: (pageMode) =>
    set(() => {
      persistPreference({ pageMode });
      return { pageMode };
    }),
  togglePageMode: () =>
    set((state) => {
      const pageMode: PageMode = state.pageMode === "paged" ? "scroll" : "paged";
      persistPreference({ pageMode });
      return { pageMode };
    }),
  toggleTocSidebar: () =>
    set((state) => {
      const tocSidebarOpen = !state.tocSidebarOpen;
      persistPreference({ tocSidebarOpen });
      return { tocSidebarOpen };
    }),
  setLoadedFile: (loadedFile, loadedFormat) =>
    set({
      loadedFile,
      loadedFormat,
      loadedBookId: null,
      loadedProfileId: null,
      initialLocation: null,
      currentLocation: null,
      loadedVersionId: null,
    }),
  setLoadedBook: (loadedFile, loadedFormat, loadedBookId, initialLocation = null, loadedVersionId = null) =>
    set((state) => ({
      loadedFile,
      loadedFormat,
      loadedBookId,
      loadedProfileId: state.loadedBookId === loadedBookId ? state.loadedProfileId : activeProfileId(),
      initialLocation,
      currentLocation: null,
      loadedVersionId,
      progressFraction: null,
    })),
  setLoadedVersionId: (loadedVersionId) => set({ loadedVersionId }),
  setProgressFraction: (progressFraction) => set({ progressFraction }),
  setZoom: (zoom) => set({ zoom }),
  clearLoadedBook: () =>
    set({
      loadedFile: null,
      loadedFormat: null,
      loadedBookId: null,
      loadedProfileId: null,
      initialLocation: null,
      loadedVersionId: null,
      currentLocation: null,
      progressFraction: null,
      zoom: 1,
    }),
}));

initPreferencesSync(
  {
    applyPreferences: (prefs) =>
      useReaderStore.setState(() => ({
        theme: prefs.theme ?? "light",
        fontSettings: { ...DEFAULT_FONT_SETTINGS, ...prefs.fontSettings },
        pageMode: prefs.pageMode ?? "paged",
        tocSidebarOpen: prefs.tocSidebarOpen ?? false,
      })),
  },
  bootProfileId,
);

let onScreen = false;

// A book on the screen stays open, for the profile it was opened with, when another tab switches. It goes when it is
// closed, so the next opening asks for the new profile's place.
export function keepBookOnScreen(): () => void {
  onScreen = true;
  return () => {
    onScreen = false;
    const { loadedProfileId, clearLoadedBook } = useReaderStore.getState();
    if (loadedProfileId !== null && loadedProfileId !== activeProfileId()) clearLoadedBook();
  };
}

useAuthStore.subscribe((state, prev) => {
  if (state.activeProfileId !== prev.activeProfileId && !onScreen) {
    useReaderStore.getState().clearLoadedBook();
  }
});
