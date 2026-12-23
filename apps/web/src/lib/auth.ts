import { create } from "zustand";
import { profileListSchema, type Profile } from "@ebook-reader/shared";

import { authClient } from "../auth/client";
import { ApiError, setBeforeOthers, setOnForbidden, setOnUnauthorized } from "./api-client";
import { activateProfile, fetchProfiles } from "./profiles-api";
import { queryClient } from "./query-client";
import { discardOtherAccounts } from "./unsaved-stash";

const PROFILE_KEY = "ebook-reader.profile";
const PROFILES_KEY = "ebook-reader.profiles";
const PROFILE_ACTIVITY_KEY = "ebook-reader.profile-activity";

export const PROFILE_PICKER_IDLE_MS = 24 * 60 * 60 * 1000;

function readStoredProfileId(): string | null {
  try {
    return localStorage.getItem(PROFILE_KEY);
  } catch {
    return null;
  }
}

function writeStoredProfileId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(PROFILE_KEY, id);
    } else {
      localStorage.removeItem(PROFILE_KEY);
    }
  } catch {
    /* profile persistence is best-effort */
  }
}

function readStoredProfiles(): Profile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = profileListSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeStoredProfiles(profiles: Profile[]): void {
  try {
    if (profiles.length > 0) {
      localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
    } else {
      localStorage.removeItem(PROFILES_KEY);
    }
  } catch {
    /* profile-list caching is best-effort */
  }
}

function readLastActivity(): number | null {
  try {
    const raw = localStorage.getItem(PROFILE_ACTIVITY_KEY);
    if (!raw) return null;
    const at = Number(raw);
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

function stampActivity(): void {
  try {
    localStorage.setItem(PROFILE_ACTIVITY_KEY, String(Date.now()));
  } catch {
    /* activity persistence is best-effort */
  }
}

function hasFreshChoice(): boolean {
  if (!readStoredProfileId()) return false;
  const last = readLastActivity();
  if (last === null) return false;
  return Date.now() - last < PROFILE_PICKER_IDLE_MS;
}

const FRESH_CHOICE_AT_BOOT = hasFreshChoice();
stampActivity();

export type AuthGateStatus = "checking" | "locked" | "forbidden" | "unlocked";

const JUKEBOX_ONLY_MESSAGE =
  "This account belongs to the Jukebox's Discord bot and can't open the library. Sign out and sign in as yourself.";

interface AuthState {
  status: AuthGateStatus;
  username: string | null;
  error: string | null;
  activeProfile: Profile | null;
  activeProfileId: string | null;
  profiles: Profile[];
  pickerRequired: boolean;
  checkStatus: () => Promise<void>;
  continueWithoutSignIn: () => void;
  signedOut: () => void;
  switchProfile: (id: string) => Promise<void>;
  followSwitch: (id: string) => void;
  refreshProfiles: () => Promise<void>;
}

function defaultProfile(profiles: Profile[]): Profile | undefined {
  return profiles.find((p) => p.isDefault) ?? profiles[0];
}

function mergeProfile(profiles: Profile[], profile: Profile): Profile[] {
  return profiles.some((p) => p.id === profile.id)
    ? profiles.map((p) => (p.id === profile.id ? profile : p))
    : [...profiles, profile];
}

let telling: (() => Promise<void>) | null = null;

// The server answers for the profile it was told last, whichever one the screen shows. Until it has heard about this
// one, every other request waits. When it can't be reached, the next request tells it again.
function tellBeforeOthers(id: string): void {
  let asked: Promise<void> | null = null;
  const tell = (): Promise<void> => {
    asked ??= activateProfile(id).then(
      (profile) => {
        if (telling !== tell) return;
        stopTelling();
        if (useAuthStore.getState().activeProfileId === id) useAuthStore.setState({ activeProfile: profile });
      },
      (err: unknown) => {
        asked = null;
        if (!(err instanceof ApiError && err.status === 404)) throw err;
        if (telling === tell) {
          stopTelling();
          writeStoredProfileId(null);
          void useAuthStore.getState().checkStatus();
        }
        throw new Error("This account no longer has the profile on the screen.");
      },
    );
    return asked;
  };
  telling = tell;
  setBeforeOthers(tell);
  tell().catch(() => undefined);
}

function stopTelling(): void {
  telling = null;
  setBeforeOthers(null);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "checking",
  username: null,
  error: null,
  activeProfile: null,
  activeProfileId: readStoredProfileId(),
  profiles: readStoredProfiles(),
  pickerRequired: !FRESH_CHOICE_AT_BOOT,

  async checkStatus() {
    const picked = FRESH_CHOICE_AT_BOOT ? readStoredProfileId() : null;
    if (picked) tellBeforeOthers(picked);
    try {
      const profiles = await fetchProfiles();

      const stored = readStoredProfileId();
      const remembered = FRESH_CHOICE_AT_BOOT ? profiles.find((p) => p.id === stored) : undefined;
      const active = remembered ?? defaultProfile(profiles);

      writeStoredProfiles(profiles);
      set({
        status: "unlocked",
        error: null,
        profiles,
        activeProfile: active ?? null,
        activeProfileId: active?.id ?? null,
        pickerRequired: remembered === undefined,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        set({ status: "locked", error: null });
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        set({ status: "forbidden", error: JUKEBOX_ONLY_MESSAGE });
        return;
      }

      set({ status: "unlocked", error: null });
    }
  },

  continueWithoutSignIn() {
    set({ status: "unlocked", error: null });
  },

  signedOut() {
    stopTelling();
    writeStoredProfileId(null);
    writeStoredProfiles([]);
    queryClient.clear();
    set({
      status: "locked",
      username: null,
      error: null,
      activeProfile: null,
      activeProfileId: null,
      profiles: [],
      pickerRequired: true,
    });
  },

  async switchProfile(id) {
    queryClient.clear();
    let profile: Profile;
    try {
      profile = await activateProfile(id);
    } catch (err) {
      const refused = err instanceof ApiError && err.status < 500;
      const marked = get().activeProfileId;
      if (!refused && marked) {
        tellBeforeOthers(marked);
        // The server may have switched and only its answer got lost. What it said since is the other profile's.
        void queryClient.resetQueries();
      }
      if (refused || id !== marked) throw err;
      writeStoredProfileId(id);
      stampActivity();
      set({ pickerRequired: false });
      return;
    }
    stopTelling();
    queryClient.clear();
    writeStoredProfiles(mergeProfile(get().profiles, profile));
    writeStoredProfileId(profile.id);
    stampActivity();
    set((s) => ({
      activeProfile: profile,
      activeProfileId: profile.id,
      profiles: mergeProfile(s.profiles, profile),
      pickerRequired: false,
    }));
  },

  // The other tab may not have reached the server, so this one tells it too. Hearing it twice does no harm.
  followSwitch(id) {
    tellBeforeOthers(id);
    if (id === get().activeProfileId) {
      set({ pickerRequired: false });
      return;
    }
    queryClient.clear();
    const profiles = readStoredProfiles();
    set({
      activeProfile: profiles.find((p) => p.id === id) ?? null,
      activeProfileId: id,
      profiles,
      pickerRequired: false,
    });
  },

  async refreshProfiles() {
    const profiles = await fetchProfiles();
    const current = get().activeProfileId;
    const still = profiles.find((p) => p.id === current);
    if (still) {
      writeStoredProfiles(profiles);
      set({ profiles, activeProfile: still });
      return;
    }
    const fallback = defaultProfile(profiles);
    queryClient.clear();
    writeStoredProfiles(profiles);
    writeStoredProfileId(null);
    set({
      profiles,
      activeProfile: fallback ?? null,
      activeProfileId: fallback?.id ?? null,
    });
  },
}));

setOnUnauthorized(() => {
  useAuthStore.getState().signedOut();
  void authClient.refresh();
});

authClient.subscribe(() => {
  const state = authClient.getState();
  if (state.status === "signed_in") discardOtherAccounts(state.user.id);
});

window.addEventListener("online", () => void telling?.().catch(() => undefined));

// Another tab changed the stored profile. None is stored after a sign-out, or when the profile on
// the screen was deleted: then the server says what is left.
window.addEventListener("storage", (event) => {
  if (event.key !== PROFILE_KEY) return;
  const auth = useAuthStore.getState();
  // Not `event.newValue`: a tab that was frozen hears of each switch when it wakes, and only the last one counts.
  const id = readStoredProfileId();
  if (id) auth.followSwitch(id);
  else void auth.refreshProfiles().catch(() => undefined);
});

setOnForbidden(() => {
  queryClient.clear();
  useAuthStore.setState({
    status: "forbidden",
    activeProfile: null,
    activeProfileId: null,
    profiles: [],
    error: JUKEBOX_ONLY_MESSAGE,
  });
});

export function useActiveProfileId(): string | null {
  return useAuthStore((s) => s.activeProfileId);
}

export function useActiveProfile(): Profile | null {
  return useAuthStore((s) => s.activeProfile);
}

export function useNeedsPicker(): boolean {
  return useAuthStore((s) => s.pickerRequired);
}
