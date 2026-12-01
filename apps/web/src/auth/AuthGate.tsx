import { useEffect, type ReactNode } from "react";

import { useLogout } from "../../vendor/ward/ward-auth-react.js";
import { useAuthStore, useNeedsPicker } from "../lib/auth";
import { ProfilePicker } from "../profiles/ProfilePicker";
import { LoginPage } from "./LoginPage";

export function AuthGate({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const checkStatus = useAuthStore((s) => s.checkStatus);
  const pickerRequired = useNeedsPicker();
  const profileCount = useAuthStore((s) => s.profiles.length);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  if (status === "checking") {
    return <Centered>Loading…</Centered>;
  }

  if (status === "locked") {
    return <LoginPage />;
  }

  if (status === "forbidden") {
    return <Forbidden message={error} />;
  }

  if (pickerRequired && profileCount > 0) {
    return <ProfilePicker />;
  }

  return <>{children}</>;
}

function Forbidden({ message }: { message: string | null }) {
  const { logout, pending } = useLogout();
  const signedOut = useAuthStore((s) => s.signedOut);
  return (
    <Centered>
      <p className="max-w-sm text-center font-ui text-sm text-ink-variant">{message}</p>
      <button
        type="button"
        disabled={pending}
        className="rounded-card border border-line-soft px-4 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
        onClick={() => {
          void (async () => {
            if (await logout()) signedOut();
          })();
        }}
      >
        {pending ? "Signing out…" : "Sign out"}
      </button>
    </Centered>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] flex-col items-center justify-center gap-3 bg-paper">
      {children}
    </div>
  );
}
