import { useState } from "react";
import type { LatexCompileResult } from "@ebook-reader/shared";

import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/Popover";
import { DiagnosticsList } from "./DiagnosticsList";
import type { LatexJumpTarget } from "./LatexEditor";

function plural(n: number, word: string): string {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}

export function LatexNotifications({
  result,
  loading,
  onJump,
  openSignal,
}: {
  result: LatexCompileResult | null | undefined;
  loading: boolean;
  onJump: (target: LatexJumpTarget) => void;
  openSignal: number;
}) {
  const [open, setOpen] = useState(false);

  const [seenSignal, setSeenSignal] = useState(openSignal);
  if (seenSignal !== openSignal) {
    setSeenSignal(openSignal);
    setOpen(true);
  }

  const errors = result?.diagnostics.filter((d) => d.severity === "error").length ?? 0;
  const warnings = result?.diagnostics.filter((d) => d.severity === "warning").length ?? 0;
  const count = errors + warnings;

  const parts: string[] = [];
  if (errors > 0) parts.push(plural(errors, "error"));
  if (warnings > 0) parts.push(plural(warnings, "warning"));
  const label = parts.length > 0 ? `Errors and warnings, ${parts.join(", ")}` : "Errors and warnings";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        title="Errors and warnings"
        className="relative inline-flex size-8 items-center justify-center rounded-card text-ink-variant transition-colors hover:bg-paper-low hover:text-ink focus-visible:outline-2 focus-visible:outline-accent data-[popup-open]:bg-paper-low data-[popup-open]:text-ink motion-reduce:transition-none"
      >
        <BellIcon />
        {count > 0 && (
          <span
            aria-hidden="true"
            className={`absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 font-ui text-micro leading-none font-semibold tabular-nums ${
              errors > 0 ? "bg-danger text-paper-raised" : "bg-paper-container-high text-ink"
            }`}
          >
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label="Errors and warnings"
        className="max-h-[70vh] w-[min(380px,calc(100vw-16px))] overflow-y-auto rounded-card border border-line bg-paper-raised shadow-float transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none"
      >
        <DiagnosticsList
          result={result}
          loading={loading}
          onJump={(target) => {
            setOpen(false);
            onJump(target);
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16z" />
      <path d="M10 21h4" />
    </svg>
  );
}
