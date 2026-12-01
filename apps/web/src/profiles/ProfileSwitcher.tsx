import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../components/ui/Menu";
import { useActiveProfile, useAuthStore } from "../lib/auth";
import { profileTintClass } from "../lib/profile-colors";

export function ProfileSwitcher({ variant = "bar" }: { variant?: "rail" | "bar" }) {
  const active = useActiveProfile();
  const profiles = useAuthStore((s) => s.profiles);
  const switchProfile = useAuthStore((s) => s.switchProfile);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!active) return null;
  const activeId = active.id;

  async function handleSwitch(id: string) {
    if (id === activeId) {
      setOpen(false);
      return;
    }
    setError(null);
    setPendingId(id);
    try {
      await switchProfile(id);
      setOpen(false);
    } catch {
      setError("Couldn't switch. Try again.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className={variant === "rail" ? "relative w-full" : "relative shrink-0"}>
      <Menu open={open} onOpenChange={setOpen} modal={false}>
        <MenuTrigger
          className={`flex h-11 items-center gap-2 rounded-card border border-line bg-paper-raised px-3 font-ui text-ui font-medium text-ink-variant transition hover:bg-paper-low focus-visible:outline-2 focus-visible:outline-accent ${variant === "rail" ? "w-full text-left" : ""}`}
        >
          <ColorSwatch color={active.color} />
          <span className={`text-ink ${variant === "rail" ? "min-w-0 flex-1" : "max-w-24 truncate"}`}>
            {active.name}
          </span>
          <ChevronGlyph className="h-4 w-4" />
        </MenuTrigger>
        <MenuPopup
          side={variant === "rail" ? "top" : "bottom"}
          align={variant === "rail" ? "start" : "end"}
          aria-label="Switch profile"
          className="w-56 overflow-hidden rounded-card border border-line bg-paper-raised shadow-float"
        >
          <MenuGroup>
            <MenuGroupLabel className="border-b border-line px-3 py-2 font-ui text-micro font-semibold text-ink-variant">
              Switch profile
            </MenuGroupLabel>
            <MenuRadioGroup value={activeId} onValueChange={(id) => void handleSwitch(id)}>
              {profiles.map((profile) => (
                <MenuRadioItem
                  key={profile.id}
                  value={profile.id}
                  closeOnClick={profile.id === activeId}
                  disabled={pendingId !== null}
                  className="flex w-full cursor-default items-center gap-2 px-3 py-2 text-left font-ui text-ui text-ink outline-none data-checked:font-semibold data-checked:text-accent data-disabled:opacity-60 data-highlighted:bg-paper-low"
                >
                  <ColorSwatch color={profile.color} />
                  <span className="wrap-anywhere">{pendingId === profile.id ? "Switching…" : profile.name}</span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
          {error && (
            <p role="alert" className="px-3 py-1.5 font-ui text-xs text-danger">
              {error}
            </p>
          )}
          <MenuItem
            onClick={() => void navigate({ to: "/profiles" })}
            className="block w-full cursor-default border-t border-line px-3 py-2 text-left font-ui text-ui text-ink-variant outline-none data-highlighted:bg-paper-low data-highlighted:text-ink"
          >
            Manage profiles
          </MenuItem>
          <MenuItem
            onClick={() => void navigate({ to: "/settings" })}
            className="block w-full cursor-default px-3 py-2 text-left font-ui text-ui text-ink-variant outline-none data-highlighted:bg-paper-low data-highlighted:text-ink"
          >
            Account
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}

function ColorSwatch({ color }: { color: Parameters<typeof profileTintClass>[0] }) {
  return <span aria-hidden className={`h-4 w-4 shrink-0 rounded-sm border border-line ${profileTintClass(color)}`} />;
}

function ChevronGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
    </svg>
  );
}
