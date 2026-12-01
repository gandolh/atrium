import { useState } from "react";
import type { Profile } from "@ebook-reader/shared";

import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { useActiveProfileId, useAuthStore } from "../lib/auth";
import { profileTintClass } from "../lib/profile-colors";

export function ProfilePicker() {
  useApplyTheme();
  const profiles = useAuthStore((s) => s.profiles);
  const activeProfileId = useActiveProfileId();
  const switchProfile = useAuthStore((s) => s.switchProfile);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(id: string) {
    setError(null);
    setPendingId(id);
    try {
      await switchProfile(id);
    } catch {
      setError("Couldn't switch profiles. Check your connection and try again.");
      setPendingId(null);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-2xl">
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Who&rsquo;s reading?
          </h1>
          <p className="font-ui text-sm text-ink-variant">Pick a profile to continue.</p>
        </div>

        <div role="group" aria-label="Profiles" className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {profiles.map((profile) => (
            <ProfileTile
              key={profile.id}
              profile={profile}
              active={profile.id === activeProfileId}
              pending={pendingId === profile.id}
              disabled={pendingId !== null}
              onSelect={() => void handleSelect(profile.id)}
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-8 text-center font-ui text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function ProfileTile({
  profile,
  active,
  pending,
  disabled,
  onSelect,
}: {
  profile: Profile;
  active: boolean;
  pending: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={active || undefined}
      disabled={disabled}
      onClick={onSelect}
      className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-card border p-6 text-center transition-colors duration-300 ease-paper disabled:cursor-default disabled:opacity-60 ${profileTintClass(profile.color)} ${
        active ? "border-accent" : "border-line-soft/60 hover:border-line"
      }`}
    >
      <span className="font-ui text-base font-semibold tracking-[-0.01em] text-ink">
        {pending ? "Switching…" : profile.name}
      </span>
    </button>
  );
}
