import { useEffect } from "react";

export function CompileButton({
  pending,
  cancelling,
  onCompile,
  onCancel,
}: {
  pending: boolean;
  cancelling: boolean;
  onCompile: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (!pending) onCompile();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pending, onCompile]);

  const label = cancelling ? "Cancelling…" : pending ? "Cancel" : "Compile";
  const title = cancelling
    ? "Cancelling the compile…"
    : pending
      ? "Cancel the running compile"
      : "Compile (Ctrl/Cmd+Enter)";

  return (
    <button
      type="button"
      onClick={pending ? onCancel : onCompile}
      disabled={cancelling}
      title={title}
      className="flex shrink-0 items-center gap-1.5 rounded-card bg-ink-fill px-3 py-1.5 font-ui text-sm font-medium text-on-ink-fill transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
    >
      <CompileIcon spinning={pending} />
      {label}
    </button>
  );
}

function CompileIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={`h-4 w-4 ${spinning ? "motion-safe:animate-spin" : ""}`}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12a7.5 7.5 0 0 1 7.5-7.5 7.5 7.5 0 0 1 6.5 3.75" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 4.5v4.5H14" />
    </svg>
  );
}
