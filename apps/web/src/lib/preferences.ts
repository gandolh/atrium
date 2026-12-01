import { preferencesSchema, type Preferences, type Profile } from "@ebook-reader/shared";

import { useAuthStore } from "./auth";
import { fetchPreferences, updatePreferences } from "./profiles-api";

function bootCacheKey(profileId: string): string {
  return `ebook-reader:preferences:${profileId}`;
}

function readCachedPreferences(profileId: string): Preferences | null {
  try {
    const raw = localStorage.getItem(bootCacheKey(profileId));
    if (raw === null) return null;
    return preferencesSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeCachedPreferences(profileId: string, prefs: Preferences): void {
  try {
    localStorage.setItem(bootCacheKey(profileId), JSON.stringify(prefs));
  } catch {
    /* boot-cache persistence is best-effort, same convention as reader-store's
       existing localStorage helpers */
  }
}

const LEGACY_THEME_KEY = "ebook-reader:theme";
const LEGACY_PAGE_MODE_KEY = "ebook-reader:page-mode";
const LEGACY_TOC_SIDEBAR_KEY = "ebook-reader:toc-sidebar-open";

function readLegacyPreferences(): Preferences {
  const legacy: Preferences = {};
  try {
    const theme = localStorage.getItem(LEGACY_THEME_KEY);
    if (theme === "sepia" || theme === "dark" || theme === "light" || theme === "system") legacy.theme = theme;
  } catch {
    /* ignore */
  }
  try {
    const pageMode = localStorage.getItem(LEGACY_PAGE_MODE_KEY);
    if (pageMode === "scroll" || pageMode === "paged") legacy.pageMode = pageMode;
  } catch {
    /* ignore */
  }
  try {
    const toc = localStorage.getItem(LEGACY_TOC_SIDEBAR_KEY);
    if (toc !== null) legacy.tocSidebarOpen = toc === "1";
  } catch {
    /* ignore */
  }
  return legacy;
}

export function getBootPreferences(profileId: string | null): Preferences {
  if (!profileId) return readLegacyPreferences();
  return readCachedPreferences(profileId) ?? readLegacyPreferences();
}

export async function loadPreferences(profileId: string, isDefault: boolean): Promise<Preferences> {
  const server = await fetchPreferences(profileId);
  const isEmpty = Object.keys(server).length === 0;

  if (isEmpty && isDefault && readCachedPreferences(profileId) === null) {
    const adopted = readLegacyPreferences();
    if (Object.keys(adopted).length > 0) {
      try {
        const merged = await updatePreferences(profileId, adopted);
        writeCachedPreferences(profileId, merged);
        return merged;
      } catch {
        writeCachedPreferences(profileId, adopted);
        return adopted;
      }
    }
  }

  writeCachedPreferences(profileId, server);
  return server;
}

const WRITE_DEBOUNCE_MS = 500;

let pendingProfileId: string | null = null;
let pendingPatch: Preferences | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function flushPreferencesWrite(): void {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (!pendingProfileId || !pendingPatch) return;
  const id = pendingProfileId;
  const patch = pendingPatch;
  pendingProfileId = null;
  pendingPatch = null;
  void updatePreferences(id, patch)
    .then((merged) => writeCachedPreferences(id, merged))
    .catch(() => {
      // Offline / server error: the optimistic cache write below already
      // stands, so the change isn't lost on THIS device — it just hasn't
      // reached the server yet. Nothing further to reconcile here; the next
      // successful write (from the next edit, or next session) carries the
      // merged patch forward.
    });
}

export function schedulePreferencesWrite(profileId: string, patch: Preferences): void {
  if (pendingProfileId && pendingProfileId !== profileId) flushPreferencesWrite();

  pendingProfileId = profileId;
  pendingPatch = { ...pendingPatch, ...patch };
  writeCachedPreferences(profileId, { ...(readCachedPreferences(profileId) ?? {}), ...patch });

  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(flushPreferencesWrite, WRITE_DEBOUNCE_MS);
}

// Flush on the way out, same idiom as `player/use-media-progress.ts`: `pagehide`
// is the reliable one (mobile Safari can skip a clean unload), `visibilitychange`
// additionally covers backgrounding a tab with no unload at all. Module-level
// (not a hook) because this module has no component lifecycle of its own —
// same convention as `auth.ts`'s `setOnUnauthorized` wiring.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPreferencesWrite);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPreferencesWrite();
  });
}

export interface PreferenceHandlers {
  applyPreferences: (prefs: Preferences) => void;
}

let wired = false;

export function initPreferencesSync(handlers: PreferenceHandlers, bootProfileId: string | null): void {
  if (wired) return;
  wired = true;

  let lastAppliedId: string | null = null;

  const apply = (profile: Profile): void => {
    if (profile.id === lastAppliedId) return;
    const isFirstCall = lastAppliedId === null;
    lastAppliedId = profile.id;

    if (isFirstCall && profile.id === bootProfileId) {
      // The store already reflects the best available guess for this exact
      // profile (`initialState`'s synchronous read, legacy fallback
      // included) — skip straight to the fetch rather than repainting from a
      // plain cache read that knows nothing of the legacy keys and would
      // momentarily blank it back to defaults.
    } else {
      handlers.applyPreferences(readCachedPreferences(profile.id) ?? {});
    }

    void loadPreferences(profile.id, profile.isDefault)
      .then((server) => {
        if (lastAppliedId === profile.id) handlers.applyPreferences(server);
      })
      .catch(() => {
        /* offline / server error — the boot-cache paint above stands. */
      });
  };

  const initial = useAuthStore.getState().activeProfile;
  if (initial) apply(initial);

  useAuthStore.subscribe((state, prev) => {
    if (state.activeProfile && state.activeProfile.id !== prev.activeProfile?.id) {
      apply(state.activeProfile);
    }
  });
}
