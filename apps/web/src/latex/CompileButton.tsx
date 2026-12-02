import { useCallback, useEffect, useState } from "react";

import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../components/ui/Menu";

const AUTO_COMPILE_KEY = "atrium.latex.autoCompile";

function readAutoCompile(): boolean {
  try {
    return window.localStorage.getItem(AUTO_COMPILE_KEY) === "on";
  } catch {
    return false;
  }
}

export function useAutoCompile(): [boolean, (next: boolean) => void] {
  const [on, setOn] = useState(readAutoCompile);
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      window.localStorage.setItem(AUTO_COMPILE_KEY, next ? "on" : "off");
    } catch {
      // The choice still holds for this visit when storage is blocked.
    }
  }, []);
  return [on, set];
}

const ITEM =
  "flex w-full cursor-default items-center gap-2 px-3 py-2 text-left font-ui text-ui text-ink outline-none data-checked:font-semibold data-highlighted:bg-paper-low max-[820px]:py-3";

export function CompileButton({
  pending,
  cancelling,
  hasPdf,
  autoCompile,
  onAutoCompileChange,
  onCompile,
  onCancel,
}: {
  pending: boolean;
  cancelling: boolean;
  hasPdf: boolean;
  autoCompile: boolean;
  onAutoCompileChange: (next: boolean) => void;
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

  const idle = hasPdf ? "Recompile" : "Compile";
  const label = cancelling ? "Cancelling…" : pending ? "Cancel" : idle;
  const title = cancelling
    ? "Cancelling the compile…"
    : pending
      ? "Cancel the running compile"
      : `${idle} (Ctrl/Cmd+Enter)`;

  return (
    <div className="flex shrink-0 rounded-card bg-ink-fill text-on-ink-fill">
      <button
        type="button"
        onClick={pending ? onCancel : onCompile}
        disabled={cancelling}
        title={title}
        className="flex h-11 items-center gap-1.5 rounded-l-card px-3 font-ui text-sm font-medium transition-colors hover:bg-ink-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
      >
        <CompileIcon spinning={pending} />
        {label}
      </button>
      <Menu modal={false}>
        <MenuTrigger
          aria-label="Compile options"
          title={autoCompile ? "Compile options (Auto compile on)" : "Compile options"}
          className="flex h-11 w-11 items-center justify-center rounded-r-card border-l border-on-ink-fill/25 transition-colors hover:bg-ink-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden className="h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
          </svg>
        </MenuTrigger>
        <MenuPopup
          align="end"
          className="w-48 overflow-hidden rounded-card border border-line bg-paper-raised shadow-float"
        >
          <MenuGroup>
            <MenuGroupLabel className="border-b border-line px-3 py-2 font-ui text-micro font-semibold text-ink-variant">
              Auto compile
            </MenuGroupLabel>
            <MenuRadioGroup value={autoCompile ? "on" : "off"} onValueChange={(v) => onAutoCompileChange(v === "on")}>
              <MenuRadioItem value="on" className={ITEM}>
                <Tick on={autoCompile} />
                On
              </MenuRadioItem>
              <MenuRadioItem value="off" className={ITEM}>
                <Tick on={!autoCompile} />
                Off
              </MenuRadioItem>
            </MenuRadioGroup>
          </MenuGroup>
        </MenuPopup>
      </Menu>
    </div>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
      className={`h-4 w-4 ${on ? "text-accent" : "invisible"}`}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12.5l4.5 4.5L19 7" />
    </svg>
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
