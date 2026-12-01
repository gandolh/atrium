import { useEffect, useRef } from "react";

import { Drawer, DrawerClose, DrawerPopup, DrawerTitle } from "../../components/ui/Drawer";
import { CloseIcon } from "../../components/ui/icons";
import { useChromeHold } from "./use-auto-hide-chrome";

export interface TocEntry {
  id: string;
  label: string;
  depth: number;
  target: unknown;
}

export function TocDrawer({
  open,
  onOpenChange,
  entries,
  onNavigate,
  currentId = null,
  title = "Contents",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: TocEntry[];
  onNavigate: (entry: TocEntry) => void;
  currentId?: string | null;
  title?: string;
}) {
  useChromeHold(open);

  const currentRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      currentRef.current?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(id);
  }, [open, currentId]);

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="left">
      <DrawerPopup
        swipeDirection="left"
        className="flex w-[85vw] max-w-sm flex-col border-r border-reader-border bg-reader-bg text-reader-fg shadow-l1"
      >
        <div className="flex items-center justify-between border-b border-reader-border px-4 py-3">
          <DrawerTitle className="text-base font-semibold">{title}</DrawerTitle>
          <DrawerClose
            aria-label="Close contents"
            className="grid h-8 w-8 place-items-center rounded-card text-reader-fg/80 hover:bg-reader-surface"
          >
            <CloseIcon />
          </DrawerClose>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-2">
          {entries.length === 0 ? (
            <p className="px-2 py-4 text-sm text-reader-fg/80">No table of contents available.</p>
          ) : (
            <ul>
              {entries.map((entry) => {
                const isCurrent = currentId !== null && entry.id === currentId;
                return (
                  <li key={entry.id} ref={isCurrent ? currentRef : undefined}>
                    <button
                      type="button"
                      onClick={() => onNavigate(entry)}
                      aria-current={isCurrent ? "true" : undefined}
                      style={{ paddingLeft: `${0.5 + entry.depth * 0.75}rem` }}
                      className={`relative block w-full rounded-card py-1.5 pr-2 text-left text-sm transition-colors ${
                        isCurrent
                          ? "bg-reader-surface font-medium text-reader-fg"
                          : "text-reader-fg/85 hover:bg-reader-surface"
                      }`}
                    >
                      {isCurrent && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 left-0 size-1.5 -translate-y-1/2 rounded-full bg-reader-accent"
                        />
                      )}
                      {entry.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
      </DrawerPopup>
    </Drawer>
  );
}
