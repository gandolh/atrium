import { useState, type RefObject } from "react";

import { Dialog, DialogPopup, DialogTitle } from "../components/ui/Dialog";
import { RadioGroup, RadioItem } from "../components/ui/RadioGroup";
import { BUTTON, BUTTON_SOLID } from "../components/button-styles";

const ROOT = "__root__";

export interface FolderOption {
  id: string;
  name: string;
  depth: number;
  ancestry: readonly string[];
}

export function MoveToDialog({
  open,
  onOpenChange,
  name,
  currentId,
  options,
  finalFocus,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  currentId: string | null;
  options: readonly FolderOption[];
  finalFocus: RefObject<HTMLElement | null>;
  onMove: (folderId: string | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        finalFocus={finalFocus}
        className="top-1/2 left-1/2 flex max-h-[min(88vh,36rem)] w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-tile border border-line bg-paper-raised text-ink shadow-float data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-safe:transition-[opacity,scale] motion-safe:duration-200 motion-safe:ease-paper"
      >
        <MoveBody
          name={name}
          current={currentId ?? ROOT}
          options={options}
          onCancel={() => onOpenChange(false)}
          onMove={(picked) => {
            onOpenChange(false);
            onMove(picked === ROOT ? null : picked);
          }}
        />
      </DialogPopup>
    </Dialog>
  );
}

function Choice({ value, depth, label }: { value: string; depth: number; label: string }) {
  return (
    <RadioItem
      value={value}
      style={{ paddingLeft: `${12 + depth * 16}px` }}
      className="group flex min-h-11 w-full items-center gap-3 rounded-card pr-3 text-left font-ui text-ui text-ink outline-none hover:bg-paper-low focus-visible:outline-2 focus-visible:outline-accent data-checked:bg-paper-low data-checked:font-semibold"
    >
      <span
        aria-hidden
        className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-outline group-data-checked:border-accent"
      >
        <span className="hidden h-2 w-2 rounded-full bg-accent group-data-checked:block" />
      </span>
      <span className="min-w-0 wrap-anywhere">{label}</span>
    </RadioItem>
  );
}

function MoveBody({
  name,
  current,
  options,
  onCancel,
  onMove,
}: {
  name: string;
  current: string;
  options: readonly FolderOption[];
  onCancel: () => void;
  onMove: (picked: string) => void;
}) {
  const [picked, setPicked] = useState(current);
  return (
    <>
      <header className="flex flex-col gap-1 px-5 pt-5 pb-3">
        <DialogTitle className="font-display text-wordmark font-medium wrap-anywhere text-ink">
          Move &ldquo;{name}&rdquo; to
        </DialogTitle>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line-soft px-3 py-2">
        <RadioGroup label="Destination folder" value={picked} onValueChange={setPicked} className="flex flex-col">
          <Choice value={ROOT} depth={0} label="Root" />
          {options.map((option) => (
            <Choice key={option.id} value={option.id} depth={option.depth + 1} label={option.name} />
          ))}
        </RadioGroup>
      </div>

      <footer className="flex justify-end gap-2 border-t border-line-soft px-5 py-3">
        <button type="button" onClick={onCancel} className={BUTTON}>
          Cancel
        </button>
        <button type="button" disabled={picked === current} onClick={() => onMove(picked)} className={BUTTON_SOLID}>
          Move
        </button>
      </footer>
    </>
  );
}
