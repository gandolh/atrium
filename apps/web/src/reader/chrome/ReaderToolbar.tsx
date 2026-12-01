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
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
      }}
      className={`pointer-events-none relative z-chrome w-full shrink-0 transition-opacity ease-paper motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      style={{ transitionDuration: `${visible ? MOTION_MS.chromeIn : MOTION_MS.chromeOut}ms` }}
    >
      <div
        className={`mx-auto mb-3 grid w-full max-w-3xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 rounded-tile border border-reader-border bg-reader-surface p-1 shadow-float max-[820px]:mb-0 max-[820px]:max-w-none max-[820px]:rounded-none max-[820px]:border-x-0 max-[820px]:border-b-0 max-[820px]:pb-[calc(4px+env(safe-area-inset-bottom,0px))] max-[820px]:shadow-bar sm:gap-3 sm:px-2 ${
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

export function ToolbarButton({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  const look =
    "grid h-11 min-w-11 place-items-center rounded-card px-2 text-reader-fg transition hover:bg-reader-bg focus-visible:outline-2 focus-visible:outline-reader-accent disabled:opacity-40";
  if (active === undefined) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={look}>
        {children}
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
      {children}
    </Toggle>
  );
}
