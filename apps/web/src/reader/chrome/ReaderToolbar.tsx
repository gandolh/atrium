import { useState, type ReactNode } from "react";

import { Toggle } from "../../components/ui/Toggle";
import { useChromeHold } from "./use-auto-hide-chrome";
import { MOTION_MS } from "../../lib/motion";

export function ReaderToolbar({
  leftControls,
  formatControls,
  rightControls,
  visible = true,
}: {
  leftControls?: ReactNode;
  formatControls?: ReactNode;
  rightControls?: ReactNode;
  visible?: boolean;
}) {
  const [focusWithin, setFocusWithin] = useState(false);
  useChromeHold(focusWithin);

  return (
    <div
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocusWithin(false);
      }}
      className={`pointer-events-none relative z-chrome w-full shrink-0 transition-opacity ease-paper motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      style={{ transitionDuration: `${visible ? MOTION_MS.chromeIn : MOTION_MS.chromeOut}ms` }}
    >
      <div
        className={`mx-auto mb-3 grid w-full max-w-4xl grid-cols-[minmax(max-content,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 rounded-tile border border-reader-border bg-reader-surface p-1 shadow-float max-[820px]:mb-0 max-[820px]:max-w-none max-[820px]:rounded-none max-[820px]:border-x-0 max-[820px]:border-b-0 max-[820px]:pb-[calc(4px+env(safe-area-inset-bottom,0px))] max-[820px]:shadow-bar md:gap-3 md:px-2 ${
          visible ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        <div className="flex shrink-0 items-center gap-1 justify-self-start">{leftControls}</div>
        <div className="flex shrink-0 items-center gap-1 justify-self-center">{formatControls}</div>
        <div className="flex min-w-0 items-center justify-end gap-2 overflow-hidden">{rightControls}</div>
      </div>
    </div>
  );
}

const BUTTON =
  "h-11 min-w-11 rounded-card px-2 text-reader-fg transition focus-visible:outline-2 focus-visible:outline-reader-accent disabled:opacity-40";

export function ToolbarButton({
  label,
  onClick,
  disabled,
  active,
  isRow = false,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  /** A line of the settings with its name written out, for what the bar has no room for on a phone. */
  isRow?: boolean;
  children: ReactNode;
}) {
  const look = isRow
    ? `${BUTTON} flex w-full items-center justify-between gap-3 text-sm hover:bg-reader-surface`
    : `${BUTTON} grid place-items-center hover:bg-reader-bg`;
  const content = (
    <>
      {isRow && <span>{label}</span>}
      {children}
    </>
  );
  if (active === undefined) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={look}>
        {content}
      </button>
    );
  }
  return (
    <Toggle
      pressed={active}
      onPressedChange={() => onClick?.()}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`${look} data-pressed:bg-place-current data-pressed:text-on-place-current`}
    >
      {content}
    </Toggle>
  );
}
