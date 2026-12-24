import { useEffect, useRef, useState } from "react";

export function PageJumpInput({
  current,
  total,
  onJump,
  unitLabel = "Page",
  percent = null,
}: {
  current: number | null;
  total: number | null;
  onJump: (page: number) => void;
  unitLabel?: string;
  percent?: number | null;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasEditingRef = useRef(false);
  // Escape blurs the field before React has rendered the cleared draft, so the blur has to be told.
  const cancelledRef = useRef(false);

  useEffect(() => {
    const isEditing = draft !== null;
    if (isEditing && !wasEditingRef.current) inputRef.current?.select();
    wasEditingRef.current = isEditing;
  }, [draft]);

  const canJump = total !== null && total > 0;

  function commit() {
    const raw = cancelledRef.current ? "" : (draft ?? inputRef.current?.value ?? "");
    cancelledRef.current = false;
    setDraft(null);
    if (!total || raw === "") return;
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) onJump(Math.min(Math.max(n, 1), total));
  }

  const fieldCh = Math.max(String(total ?? 999).length, 3);

  return (
    <div className="flex shrink-0 items-center gap-2 text-ui font-normal text-reader-fg/80" aria-live="off">
      {canJump ? (
        <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
          <span className="hidden sm:inline">{unitLabel}</span>
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            aria-label={`Go to ${unitLabel.toLowerCase()} (1 to ${total})`}
            value={draft ?? String(current ?? "")}
            onFocus={() => setDraft(String(current ?? ""))}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                inputRef.current?.blur();
              } else if (e.key === "Escape") {
                e.preventDefault();
                cancelledRef.current = true;
                inputRef.current?.blur();
              }
            }}
            style={{ width: `${fieldCh + 1.5}ch` }}
            className="h-10 rounded-card border border-outline bg-reader-surface px-1 text-center text-ui font-medium text-reader-fg tabular-nums transition focus-visible:outline-2 focus-visible:outline-reader-accent max-[820px]:h-11 max-[820px]:text-input-phone"
          />
          <span>/ {total}</span>
          <button
            type="button"
            // The press leaves the focus in the field, so the click is what takes it out, and that commits once.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => inputRef.current?.blur()}
            aria-label={`Go to ${unitLabel.toLowerCase()}`}
            title="Go"
            className="hidden h-10 rounded-card border border-reader-border bg-place-current px-3 text-ui font-semibold text-on-place-current transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-reader-accent sm:inline"
          >
            Go
          </button>
        </span>
      ) : (
        <span className="whitespace-nowrap tabular-nums">{unitLabel} …</span>
      )}
      {percent !== null && <span className="hidden px-1.5 py-0.5 text-ui tabular-nums md:inline">{percent}%</span>}
    </div>
  );
}
