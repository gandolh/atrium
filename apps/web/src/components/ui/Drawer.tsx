import { Drawer as BaseDrawer } from "@base-ui/react/drawer";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../lib/cn";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  swipeDirection: "left" | "right";
  disablePointerDismissal?: boolean;
  children: ReactNode;
}

export function Drawer({ open, onOpenChange, swipeDirection, disablePointerDismissal, children }: DrawerProps) {
  return (
    <BaseDrawer.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next && details.reason === "escape-key" && details.event.defaultPrevented) return;
        onOpenChange(next);
      }}
      swipeDirection={swipeDirection}
      disablePointerDismissal={disablePointerDismissal}
    >
      {children}
    </BaseDrawer.Root>
  );
}

export interface DrawerPopupProps extends WithClass<ComponentProps<typeof BaseDrawer.Popup>> {
  swipeDirection: "left" | "right";
  backdropClassName?: string;
  children: ReactNode;
}

export function DrawerPopup({ className, backdropClassName, swipeDirection, children, ...props }: DrawerPopupProps) {
  const edge = swipeDirection === "left" ? "left-0" : "right-0";
  const away =
    swipeDirection === "left"
      ? "data-ending-style:-translate-x-full data-starting-style:-translate-x-full"
      : "data-ending-style:translate-x-full data-starting-style:translate-x-full";
  return (
    <BaseDrawer.Portal>
      <BaseDrawer.Backdrop
        className={cn(
          "fixed inset-0 z-overlay bg-black/40 opacity-[calc(1-var(--drawer-swipe-progress))] backdrop-blur-md data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 motion-safe:transition-opacity",
          backdropClassName,
        )}
      />
      <BaseDrawer.Viewport className="fixed inset-0 z-popup">
        <BaseDrawer.Popup
          {...props}
          className={cn(
            "absolute inset-y-0 outline-none data-swiping:duration-0 data-swiping:select-none motion-safe:transition-transform",
            edge,
            "translate-x-(--drawer-swipe-movement-x)",
            away,
            className,
          )}
        >
          {children}
        </BaseDrawer.Popup>
      </BaseDrawer.Viewport>
    </BaseDrawer.Portal>
  );
}

export const DrawerTitle = BaseDrawer.Title;

export const DrawerClose = BaseDrawer.Close;
