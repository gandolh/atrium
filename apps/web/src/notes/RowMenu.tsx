import { useRef, useState } from "react";

import { DotsIcon } from "../components/ui/icons";
import { MoveToDialog, type FolderOption } from "./MoveToDialog";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/Menu";

const ITEM = "block w-full cursor-default px-3 py-2 text-left text-sm outline-none";

export interface RowMenuItem {
  label: string;
  onSelect?: () => void;
  move?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

export function RowMenu({
  name,
  items,
  currentId,
  options,
  onMove,
}: {
  name: string;
  items: readonly RowMenuItem[];
  currentId: string | null;
  options: readonly FolderOption[];
  onMove: (folderId: string | null) => void;
}) {
  const [moving, setMoving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Menu modal={false}>
        <MenuTrigger
          ref={trigger}
          aria-label={`More actions for ${name}`}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-card text-ink transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-accent max-[820px]:h-11 max-[820px]:w-11"
        >
          <DotsIcon className="h-[18px] w-[18px]" />
        </MenuTrigger>
        <MenuPopup
          align="end"
          className="w-48 overflow-hidden rounded-card border border-line bg-paper-raised font-ui shadow-float"
        >
          {items.map((item) => (
            <MenuItem
              key={item.label}
              disabled={item.disabled}
              onClick={item.move ? () => setMoving(true) : item.onSelect}
              className={`${ITEM} ${
                item.disabled
                  ? "cursor-not-allowed text-ink-variant"
                  : item.danger
                    ? "text-danger data-[highlighted]:bg-danger-soft/50"
                    : "text-ink data-[highlighted]:bg-paper-low"
              }`}
            >
              {item.label}
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
      <MoveToDialog
        open={moving}
        onOpenChange={setMoving}
        name={name}
        currentId={currentId}
        options={options}
        finalFocus={trigger}
        onMove={onMove}
      />
    </>
  );
}
