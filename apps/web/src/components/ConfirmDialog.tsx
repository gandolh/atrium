import type { ReactNode, RefObject } from "react";

import { cn } from "../lib/cn";
import { BUTTON, BUTTON_SOLID } from "./button-styles";
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "./ui/Dialog";

const DANGER_BUTTON = cn(BUTTON, "border-danger/50 text-danger hover:bg-danger-soft/50");

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  pendingLabel?: string;
  error?: string | null;
  finalFocus?: RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  danger = false,
  pending = false,
  pendingLabel,
  error,
  finalFocus,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel();
      }}
    >
      <DialogPopup
        finalFocus={finalFocus}
        className="top-1/2 left-1/2 flex max-h-[min(88vh,36rem)] w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-tile border border-line bg-paper-raised text-ink shadow-float data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-safe:transition-[opacity,scale] motion-safe:duration-200 motion-safe:ease-paper"
      >
        <header className="flex flex-col gap-2 px-5 pt-5 pb-4">
          <DialogTitle className="font-display text-wordmark font-medium wrap-anywhere text-ink">{title}</DialogTitle>
          <DialogDescription render={<div />} className="font-ui text-ui text-ink-variant">
            {children}
          </DialogDescription>
          {error && (
            <p role="alert" className="font-ui text-ui text-danger">
              {error}
            </p>
          )}
        </header>
        <footer className="flex justify-end gap-2 border-t border-line-soft px-5 py-3">
          <button data-autofocus type="button" disabled={pending} onClick={onCancel} className={BUTTON}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onConfirm}
            className={danger ? DANGER_BUTTON : BUTTON_SOLID}
          >
            {pending ? (pendingLabel ?? "Working…") : confirmLabel}
          </button>
        </footer>
      </DialogPopup>
    </Dialog>
  );
}
