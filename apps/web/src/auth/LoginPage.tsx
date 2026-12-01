import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useLogin, useSession, useWardSignIn } from "../../vendor/ward/ward-auth-react.js";
import { useAuthStore } from "../lib/auth";
import { listOfflineBooks } from "../lib/offline-store";
import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { authMessage, sessionReasonMessage } from "./messages";

const APP_ROOT = import.meta.env.BASE_URL;

export function LoginPage() {
  useApplyTheme();
  const session = useSession();
  const { login, pending, error, reset } = useLogin();
  const ward = useWardSignIn();
  const checkStatus = useAuthStore((s) => s.checkStatus);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    ward.reset();
    if (await login(username.trim(), password)) {
      setPassword("");
      await checkStatus();
    }
  }

  function signInWithWard() {
    reset();
    const here = `${window.location.pathname}${window.location.search}`;
    const returnTo = window.location.pathname.startsWith(`${APP_ROOT}login`) ? APP_ROOT : here;
    void ward.signIn({ returnTo });
  }

  const notice =
    (error && authMessage(error)) ??
    (ward.error && authMessage(ward.error)) ??
    (session.status === "signed_out" ? sessionReasonMessage(session.reason) : null) ??
    (session.status === "error" ? authMessage(session.error) : null);
  const wardEnabled = session.status === "signed_out" && session.ward.enabled;

  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] items-center justify-center bg-paper px-5 py-12">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <p className="font-display text-2xl font-semibold tracking-tight text-accent">Atrium</p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink">Sign in</h1>
          <p className="font-ui text-sm text-ink-variant">Your library, notes and reading, where you left them.</p>
        </div>

        {notice && (
          <p
            role="alert"
            className="rounded-card border border-line-soft/70 bg-paper-low/60 px-4 py-3 font-ui text-sm text-ink tabular-nums"
          >
            {notice}
          </p>
        )}

        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="font-ui text-sm font-medium text-ink-variant">Username</span>
            <input
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-11 w-full rounded-card border border-outline bg-paper-raised px-3 font-ui text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-ui text-sm font-medium text-ink-variant">Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-card border border-outline bg-paper-raised px-3 font-ui text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="rounded-sm bg-ink-fill px-4 py-2 font-ui text-sm font-semibold text-on-ink-fill transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>

        {wardEnabled && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3" aria-hidden>
              <span className="h-px flex-1 bg-line-soft" />
              <span className="font-ui text-xs text-ink-variant">or</span>
              <span className="h-px flex-1 bg-line-soft" />
            </div>
            <button
              type="button"
              disabled={ward.pending}
              onClick={signInWithWard}
              className="rounded-card border border-line-soft px-4 py-2 font-ui text-sm font-medium text-ink transition hover:bg-paper-low focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
            >
              {ward.pending ? "Going to Ward…" : "Sign in with Ward"}
            </button>
          </div>
        )}

        <DownloadedBooks />
      </div>
    </div>
  );
}

function DownloadedBooks() {
  const navigate = useNavigate();
  const continueWithoutSignIn = useAuthStore((s) => s.continueWithoutSignIn);
  const [downloaded, setDownloaded] = useState(0);

  useEffect(() => {
    let live = true;
    void listOfflineBooks(null).then((books) => {
      if (live) setDownloaded(books.length);
    });
    return () => {
      live = false;
    };
  }, []);

  if (downloaded === 0) return null;
  return (
    <button
      type="button"
      className="self-start font-ui text-sm text-ink-variant underline transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      onClick={() => {
        continueWithoutSignIn();
        void navigate({ to: "/books" });
      }}
    >
      Read downloaded books
    </button>
  );
}
