import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useRef, type ComponentProps, type ReactNode, type RefObject } from "react";

import { cn } from "../../lib/cn";

type WithClass<P> = Omit<P, "className"> & { className?: string };

const FIELD = "input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  disablePointerDismissal?: boolean;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, onOpenChangeComplete, disablePointerDismissal, children }: DialogProps) {
  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "escape-key" && details.event.defaultPrevented) return;
        onOpenChange(next);
      }}
      onOpenChangeComplete={onOpenChangeComplete}
      disablePointerDismissal={disablePointerDismissal}
    >
      {children}
    </BaseDialog.Root>
  );
}

export interface DialogPopupProps extends WithClass<Omit<ComponentProps<typeof BaseDialog.Popup>, "initialFocus">> {
  finalFocus?: RefObject<HTMLElement | null>;
  backdropClassName?: string;
}

export function DialogPopup({ className, backdropClassName, finalFocus, children, ...props }: DialogPopupProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop
        className={cn(
          "fixed inset-0 z-overlay bg-black/40 backdrop-blur-md data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:transition-opacity",
          backdropClassName,
        )}
      />
      <BaseDialog.Popup
        {...props}
        ref={popupRef}
        finalFocus={finalFocus}
        initialFocus={() =>
          popupRef.current?.querySelector<HTMLElement>("[data-autofocus]") ??
          popupRef.current?.querySelector<HTMLElement>(FIELD) ??
          popupRef.current?.querySelector<HTMLElement>("footer button:not(:disabled)") ??
          true
        }
        className={cn("fixed z-popup outline-none", className)}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

export const DialogTitle = BaseDialog.Title;

export const DialogDescription = BaseDialog.Description;

export const DialogClose = BaseDialog.Close;
