import { useState, type ReactElement, type ReactNode } from "react";

import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../../components/ui/Popover";
import { useChromeHold } from "./use-auto-hide-chrome";

export function SettingsPopover({
  trigger,
  title,
  children,
}: {
  trigger: ReactElement;
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useChromeHold(open);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} aria-label={title} />
      <PopoverPopup
        side="top"
        className="w-72 rounded-card border border-reader-border bg-reader-bg p-4 text-reader-fg shadow-float transition data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none"
      >
        <PopoverTitle className="mb-3 text-sm font-semibold">{title}</PopoverTitle>
        <div className="flex flex-col gap-4">{children}</div>
      </PopoverPopup>
    </Popover>
  );
}
