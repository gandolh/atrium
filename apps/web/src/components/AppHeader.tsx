import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { ProfileSwitcher } from "../profiles/ProfileSwitcher";
import { Wordmark } from "./Rail";
import { useShellSlot } from "./shell-context";
import { ThemePopover } from "./ThemeSwitch";
import { UserMenu } from "./UserMenu";

export function AppHeader({
  caption,
  search,
  actions,
}: {
  caption?: ReactNode;
  search?: ReactNode;
  actions?: ReactNode;
}) {
  const { slot, chrome } = useShellSlot();
  if (!slot) return null;

  return createPortal(
    <>
      {
        <div className="relative z-sticky hidden border-b border-line bg-paper-raised shadow-l1 min-[821px]:block">
          <div className="mx-auto flex h-18 w-full max-w-(--container-page) items-center justify-between gap-4 px-8">
            {chrome === "bar" && <Wordmark />}
            {search && <div className="max-w-105 min-w-0 flex-1">{search}</div>}
            {caption && <div className="min-w-0">{caption}</div>}
            <div className="ml-auto flex items-center gap-3">
              {actions}
              <UserMenu />
            </div>
          </div>
        </div>
      }
      <header className="relative z-sticky border-b border-line bg-paper-raised shadow-l1 min-[821px]:hidden">
        <div className="flex h-15 items-center justify-between gap-2 px-4">
          <Wordmark className="py-2" />
          <div className="flex items-center gap-2">
            <ProfileSwitcher variant="bar" />
            <ThemePopover />
            <UserMenu />
          </div>
        </div>
        {search && <div className="px-4 pb-3">{search}</div>}
        {caption && <div className="px-4 pb-2">{caption}</div>}
      </header>
    </>,
    slot,
  );
}
