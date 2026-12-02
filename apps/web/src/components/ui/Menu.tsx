import { Menu as BaseMenu } from "@base-ui/react/menu";
import type { ComponentProps } from "react";

import { cn } from "../../lib/cn";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export const Menu = BaseMenu.Root;

export const MenuTrigger = BaseMenu.Trigger;

export interface MenuPopupProps extends WithClass<ComponentProps<typeof BaseMenu.Popup>> {
  side?: ComponentProps<typeof BaseMenu.Positioner>["side"];
  align?: ComponentProps<typeof BaseMenu.Positioner>["align"];
  sideOffset?: number;
  positionerClassName?: string;
  anchor?: ComponentProps<typeof BaseMenu.Positioner>["anchor"];
}

export function MenuPopup({
  side = "bottom",
  align = "start",
  sideOffset = 4,
  positionerClassName,
  anchor,
  className,
  ...props
}: MenuPopupProps) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        anchor={anchor}
        className={cn("z-popup outline-none", positionerClassName)}
      >
        <BaseMenu.Popup {...props} className={cn("outline-none", className)} />
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export const MenuItem = BaseMenu.Item;
export const MenuGroup = BaseMenu.Group;
export const MenuGroupLabel = BaseMenu.GroupLabel;
export const MenuRadioGroup = BaseMenu.RadioGroup;
export const MenuRadioItem = BaseMenu.RadioItem;
export const MenuSeparator = BaseMenu.Separator;
