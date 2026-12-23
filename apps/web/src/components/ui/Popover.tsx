import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ComponentProps } from "react";

import { cn } from "../../lib/cn";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export const Popover = BasePopover.Root;

export const PopoverTrigger = BasePopover.Trigger;

export interface PopoverPopupProps extends WithClass<ComponentProps<typeof BasePopover.Popup>> {
  side?: ComponentProps<typeof BasePopover.Positioner>["side"];
  align?: ComponentProps<typeof BasePopover.Positioner>["align"];
  sideOffset?: number;
}

export function PopoverPopup({
  side = "bottom",
  align = "center",
  sideOffset = 8,
  className,
  ...props
}: PopoverPopupProps) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner side={side} align={align} sideOffset={sideOffset} className="z-popup">
        <BasePopover.Popup {...props} className={cn("outline-none", className)} />
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}

export const PopoverTitle = BasePopover.Title;

export const PopoverClose = BasePopover.Close;
