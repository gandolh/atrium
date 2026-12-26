import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

import { Toggle } from "./components/ui/Toggle";
import { cn } from "./lib/cn";
import { HandwritingIcon, MoreIcon } from "./icons";

// Every width where Tailwind's `md:` is off, which is where the toolbar's buttons are 44 px.
const NARROW_QUERY = "not all and (min-width: 48rem)";
const OWN_POPUPS = '[role="menu"], [role="dialog"]';
const OPEN_POPUP = '[aria-haspopup][aria-expanded="true"], [data-popup-open]';

const BUTTON =
  "grid h-11 w-11 flex-none place-items-center rounded-sm border border-line-soft/60 focus-visible:outline-2 focus-visible:outline-accent";
const MESSAGE = "font-ui text-xs text-ink-variant";

function isNarrow(): boolean {
  return typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches;
}

function subscribeNarrow(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useToolsFold(): boolean {
  return useSyncExternalStore(subscribeNarrow, isNarrow, () => false);
}

interface ToolFoldProps {
  tools: ReactNode;
  ink: { color: string; thickness: number };
  colours: ReactNode;
  thickness: ReactNode;
  pages: ReactNode;
  paper: ReactNode;
  refusal: string | null;
  assist: { on: boolean; onChange: (on: boolean) => void; status: string | null };
}

function Group({ word, className, children }: { word: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="font-ui text-xs font-medium text-ink-variant">{word}</span>
      {children}
    </div>
  );
}

export function ToolFold({ tools, ink, colours, thickness, pages, paper, refusal, assist }: ToolFoldProps) {
  const [open, setOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (rootRef.current?.contains(target) || target.closest(OWN_POPUPS)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open || event.defaultPrevented) return;
    // The nib menu and the colour popup close on Escape first, whether the key was pressed inside them or on their button.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    if (event.currentTarget.querySelector(OPEN_POPUP)) return;
    setOpen(false);
    moreRef.current?.focus();
  };

  const says = Boolean(refusal ?? assist.status);
  const dot = 6 + ink.thickness * 6;
  const name = open ? "Fewer tools" : assist.on ? "More tools, handwriting to text is on" : "More tools";

  return (
    <div ref={rootRef} onKeyDown={onKeyDown} className="relative border-t border-line-soft/50">
      <div className="flex items-center gap-2 px-4 py-2">
        {tools}
        <button
          type="button"
          aria-label="Color and thickness"
          title="Color and thickness"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(true)}
          className={cn(BUTTON, "bg-paper-low")}
        >
          <span className="grid size-8 place-items-center rounded-full bg-note-sheet ring-1 ring-black/10">
            <span className="block rounded-full" style={{ width: dot, height: dot, background: ink.color }} />
          </span>
        </button>
        <button
          ref={moreRef}
          type="button"
          aria-label={name}
          title={name}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((was) => !was)}
          className={cn(
            BUTTON,
            "relative ml-auto",
            open ? "bg-paper-raised shadow-sm" : "bg-paper-low",
            open || assist.on ? "text-accent" : "text-ink-variant",
          )}
        >
          <MoreIcon />
          {assist.on && !open && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent" />}
        </button>
      </div>
      {/* The two messages keep their place in this block whether it is folded or not, so they are never made anew.
          Folded, two lines fill the 8 px under the buttons and the 24 px a host leaves above the page. */}
      <div
        id={panelId}
        className={cn(
          "absolute inset-x-0 top-full flex flex-col bg-paper px-4",
          open && "border-y border-line-soft/50 pt-2 pb-4 shadow-float",
          !open && says && "-mt-2",
        )}
      >
        {open && <Group word="Color">{colours}</Group>}
        {open && (
          <div className="mt-3 flex items-start justify-between gap-3">
            <Group word="Thickness">{thickness}</Group>
            <Group word="Pages">{pages}</Group>
          </div>
        )}
        {open && (
          <Group word="Paper" className="mt-3">
            <div className="flex items-center gap-2">{paper}</div>
          </Group>
        )}
        <span role="status" className={cn(MESSAGE, open && "not-empty:mt-1")}>
          {refusal}
        </span>
        {open && (
          <Toggle
            pressed={assist.on}
            onPressedChange={assist.onChange}
            className="mt-3 flex h-11 items-center gap-2 self-start rounded-sm border border-line-soft/60 bg-paper-low px-3 font-ui text-sm text-ink-variant focus-visible:outline-2 focus-visible:outline-accent data-pressed:bg-paper-raised data-pressed:text-accent data-pressed:shadow-sm"
          >
            <HandwritingIcon />
            Handwriting to text
          </Toggle>
        )}
        <span role="status" className={cn(MESSAGE, open && "not-empty:mt-1")}>
          {assist.status}
        </span>
      </div>
    </div>
  );
}
