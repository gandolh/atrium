import { forwardRef, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import {
  useChangePassword,
  useLogout,
  useRenameUser,
  useSession,
  useSetLocalPassword,
  useWardLink,
  useWardResult,
  useWardSignOut,
  useWardUnlink,
} from "../../vendor/ward/ward-auth-react.js";
import { AppHeader } from "../components/AppHeader";
import { PAGE_FRAME, PAGE_TITLE } from "../components/page-frame";
import { useAuthStore } from "../lib/auth";
import { useOfflineDownload } from "../lib/use-library";
import { formatBytes } from "../latex/latex-paths";
import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { accountMessage } from "./messages";

export function AccountSettings() {
  useApplyTheme();
  const session = useSession();
  const signedOut = useAuthStore((s) => s.signedOut);

  useEffect(() => {
    if (session.status === "signed_out") signedOut();
  }, [session.status, signedOut]);

  return (
    <main className={`${PAGE_FRAME} gap-6 text-ink [&>*]:max-w-3xl`}>
      <AppHeader />

      <div className="flex flex-col gap-1">
        <h1 className={PAGE_TITLE}>Settings</h1>
        {session.status === "signed_in" && (
          <p className="font-ui text-sm text-ink-variant">
            Signed in as <span className="font-semibold text-ink">{session.user.username}</span>
            {session.session.origin === "ward" ? " with Ward." : " with your password."}
          </p>
        )}
      </div>

      {session.status === "signed_in" ? (
        <>
          <WardResult />
          <ChangeUsername current={session.user.username} />
          {session.user.hasPassword ? <ChangePassword /> : <FirstPassword />}
          {session.ward.enabled && <WardLink linked={session.ward.linked} hasPassword={session.user.hasPassword} />}
          <ThisDevice />
          <SignOut wardSession={session.session.origin === "ward"} />
        </>
      ) : (
        <p className="font-ui text-sm text-ink-variant">Loading…</p>
      )}
    </main>
  );
}

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-card border border-line-soft/70 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-medium text-ink">{title}</h2>
        {description && <p className="font-ui text-sm text-ink-variant">{description}</p>}
      </div>
      {children}
    </section>
  );
}

const INPUT =
  "w-full h-11 rounded-card border border-outline bg-paper-raised px-3 font-ui text-sm text-ink max-[820px]:text-input-phone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const PRIMARY =
  "self-start rounded bg-ink-fill px-4 py-1.5 font-ui text-sm font-semibold text-on-ink-fill transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50";
const SECONDARY =
  "self-start rounded-card border border-line-soft px-4 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60";

const PasswordField = forwardRef<
  HTMLInputElement,
  {
    label: string;
    autoComplete: "current-password" | "new-password";
    value: string;
    onChange: (value: string) => void;
  }
>(function PasswordField({ label, autoComplete, value, onChange }, ref) {
  return (
    <label className="flex max-w-sm flex-col gap-1.5">
      <span className="font-ui text-sm font-medium text-ink-variant">{label}</span>
      <input
        ref={ref}
        type="password"
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
    </label>
  );
});

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="font-ui text-sm text-danger tabular-nums">
      {children}
    </p>
  );
}

function Done({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="font-ui text-sm text-ink">
      {children}
    </p>
  );
}

function WardResult() {
  const { result, error, clear } = useWardResult();
  if (!result && !error) return null;
  const text =
    result === "linked"
      ? "Your Ward account is linked. You can sign in with it from now on."
      : result === "reauthenticated"
        ? "Ward confirmed it's you. Set your password below."
        : error
          ? accountMessage(error)
          : "";
  return (
    <div className="flex items-start justify-between gap-4 rounded-card border border-line-soft/70 bg-paper-low/60 px-4 py-3">
      <p role="status" className="font-ui text-sm text-ink">
        {text}
      </p>
      <button
        type="button"
        onClick={clear}
        className="shrink-0 font-ui text-sm text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        Dismiss
      </button>
    </div>
  );
}

function ChangePassword() {
  const { changePassword, pending, error, done } = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await changePassword(current, next)) {
      setCurrent("");
      setNext("");
    }
  }

  return (
    <Section title="Password" description="Changing it signs out every other device on this account.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />
        <PasswordField label="New password" autoComplete="new-password" value={next} onChange={setNext} />
        {error && <Alert>{accountMessage(error)}</Alert>}
        {done && !error && <Done>Password changed.</Done>}
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending ? "Saving…" : "Change password"}
        </button>
      </form>
    </Section>
  );
}

function FirstPassword() {
  const local = useSetLocalPassword();
  const [next, setNext] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await local.setPassword(next)) setNext("");
  }

  const needsWard = local.error?.code === "reauthentication_required";
  return (
    <Section
      title="Atrium password"
      description="This account signs in with Ward only. Set a password so you can still get in while Ward is down."
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <PasswordField label="New password" autoComplete="new-password" value={next} onChange={setNext} />
        {local.error && <Alert>{accountMessage(local.error)}</Alert>}
        {local.done && !local.error && <Done>Password set.</Done>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={local.pending} className={PRIMARY}>
            {local.pending ? "Saving…" : "Set password"}
          </button>
          {needsWard && (
            <button type="button" onClick={() => void local.reauthenticate()} className={SECONDARY}>
              Confirm with Ward
            </button>
          )}
        </div>
      </form>
    </Section>
  );
}

function WardLink({ linked, hasPassword }: { linked: boolean; hasPassword: boolean }) {
  const link = useWardLink();
  const unlink = useWardUnlink();
  const [password, setPassword] = useState("");
  const field = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = linked ? await unlink.unlink(password) : await link.link(password);
    if (!ok) field.current?.focus();
  }

  const action = linked ? unlink : link;
  const pending = linked ? unlink.pending : link.pending;
  const label = linked
    ? unlink.pending
      ? "Unlinking…"
      : "Unlink Ward"
    : link.pending
      ? "Going to Ward…"
      : "Link Ward account";
  const needsPassword = linked && !hasPassword;

  return (
    <Section
      title="Ward"
      description={
        !linked
          ? "Link your Ward account to sign in here with Ward as well as your password. Type your password to confirm it's you."
          : hasPassword
            ? "Linked. You can sign in with Ward or with your password. Type your password to unlink."
            : "Linked, and it's your only way in. Set a password above before unlinking."
      }
    >
      {!needsPassword && (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <PasswordField
            ref={field}
            label="Current password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          {action.error && <Alert>{accountMessage(action.error)}</Alert>}
          <button type="submit" disabled={pending} className={SECONDARY}>
            {label}
          </button>
        </form>
      )}
    </Section>
  );
}

function ChangeUsername({ current }: { current: string }) {
  const rename = useRenameUser();
  const [name, setName] = useState(current);
  const [empty, setEmpty] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (rename.pending) return;
    const next = name.trim();
    if (next === "") {
      setEmpty(true);
      field.current?.focus();
      return;
    }
    if (next === current) return;
    if (!(await rename.renameUser(next))) field.current?.focus();
  }

  const error = empty ? "Enter a username." : rename.error ? accountMessage(rename.error) : null;
  return (
    <Section title="Username" description="What you sign in with. Your profiles and library stay as they are.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <label className="flex max-w-sm flex-col gap-1.5">
          <span className="font-ui text-sm font-medium text-ink-variant">Username</span>
          <input
            ref={field}
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setEmpty(false);
              rename.reset();
            }}
            className={INPUT}
          />
        </label>
        {error && <Alert>{error}</Alert>}
        {rename.done && !error && <Done>Username changed. Sign in with {current} from now on.</Done>}
        <button type="submit" disabled={rename.pending} className={PRIMARY}>
          {rename.pending ? "Saving…" : "Change username"}
        </button>
      </form>
    </Section>
  );
}

function ThisDevice() {
  const { isSupported, downloaded, storage } = useOfflineDownload();
  const count = downloaded.length;
  let text: string;
  if (!isSupported) text = "This browser can't keep books offline.";
  else if (count === 0 || !storage || storage.quota <= 0) text = "No books saved for offline reading on this device.";
  else {
    const pct = Math.min(100, Math.round((storage.usage / storage.quota) * 100));
    text = `${count} ${count === 1 ? "book" : "books"} saved for offline reading ${count === 1 ? "uses" : "use"} ${formatBytes(storage.usage)}, ${pct}% of the space this browser allows.`;
  }
  return (
    <Section title="This device">
      <p className="font-ui text-sm text-ink tabular-nums">{text}</p>
    </Section>
  );
}

function SignOut({ wardSession }: { wardSession: boolean }) {
  const { logout, pending, error } = useLogout();
  const out = useWardSignOut();
  const failure = error ?? out.error;

  return (
    <Section title="Sign out" description="Atrium forgets this device's profile choice too.">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending || out.pending} onClick={() => void logout()} className={PRIMARY}>
          {pending ? "Signing out…" : "Sign out"}
        </button>
        {wardSession && (
          <button
            type="button"
            disabled={pending || out.pending}
            onClick={() => void out.signOut()}
            className={SECONDARY}
          >
            {out.pending ? "Signing out…" : "Sign out of Ward too"}
          </button>
        )}
      </div>
      {failure && <Alert>{accountMessage(failure)}</Alert>}
    </Section>
  );
}
