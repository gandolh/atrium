import type { ReactNode } from "react";

export function RecoveredBanner({
  subject,
  at,
  replaced = false,
  onRestore,
  onDiscard,
  className = "",
}: {
  subject: ReactNode;
  at: number;
  /** The copy is a text that was on the server until the person replaced it. */
  replaced?: boolean;
  onRestore: () => void;
  onDiscard: () => void;
  className?: string;
}) {
  const when = new Date(at);
  const sameDay = when.toDateString() === new Date().toDateString();
  const stamp = sameDay
    ? when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  return (
    <div
      role="region"
      aria-label={replaced ? "Replaced text" : "Recovered unsaved changes"}
      className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-paper-low py-2 ${className}`}
    >
      <p className="min-w-0 flex-1 font-ui text-sm text-ink">
        <span className="font-semibold">{replaced ? "The text you replaced" : "Recovered unsaved changes"}</span>{" "}
        {replaced ? "in" : "to"} {subject} {replaced ? "at" : "from"} <span className="tabular-nums">{stamp}</span>
        {replaced ? " is kept in this browser." : ", which never reached the server."}
      </p>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={onRestore}
          className="rounded-card border border-line-soft px-3 py-1 font-ui text-xs font-semibold text-ink transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-accent"
        >
          {replaced ? "Restore it" : "Restore them"}
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="rounded-card px-3 py-1 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
