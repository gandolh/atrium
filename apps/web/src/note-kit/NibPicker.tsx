import { useRef, useState } from "react";
import { NOTE_NIBS, NOTE_TOOL_LABELS, type NoteNib, type StrokePoint } from "@ebook-reader/shared";

import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem } from "./components/ui/Menu";
import { RadioItem } from "./components/ui/RadioGroup";
import { ChevronDownIcon } from "./icons";
import { strokeLayers } from "./page-geometry";

const SWATCH_POINTS: StrokePoint[] = Array.from({ length: 28 }, (_, i) => {
  const t = i / 27;
  return [0.05 + t * 0.9, 0.11 - Math.sin(t * Math.PI * 1.6) * 0.022, 0.14 + Math.sin(t * Math.PI) * 0.84];
});
const SWATCH_SIZE = 0.05;
const SWATCH_VIEWBOX = "30 30 940 150";

function NibSwatch({ nib, color, className }: { nib: NoteNib; color: string; className: string }) {
  const layers = strokeLayers({ tool: nib, color, size: SWATCH_SIZE, points: SWATCH_POINTS });
  return (
    <svg viewBox={SWATCH_VIEWBOX} className={className} aria-hidden="true">
      {layers.map((layer, i) => (
        <path key={i} d={layer.d} fill={color} fillOpacity={layer.opacity} />
      ))}
    </svg>
  );
}

const NIB_ICON_PATHS: Record<NoteNib, string[]> = {
  pen: ["M4 20 L6.5 14.5 L15.5 5.5 L18.5 8.5 L9.5 17.5 Z"],
  "fountain-pen": ["M4 20 L7 13.5 L15.5 5 L19 8.5 L10.5 17 Z", "M4 20 L11.5 12.5"],
  pencil: ["M4 20 L6.5 14.5 L15.5 5.5 L18.5 8.5 L9.5 17.5 Z", "M6.5 14.5 L9.5 17.5", "M12.5 8.5 L15.5 11.5"],
};

function NibIcon({ nib }: { nib: NoteNib }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {NIB_ICON_PATHS[nib].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function NibSlot({
  nib,
  active,
  onSelect,
  color,
}: {
  nib: NoteNib;
  active: boolean;
  onSelect: (nib: NoteNib) => void;
  color: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const chevronRef = useRef<HTMLButtonElement>(null);
  const name = NOTE_TOOL_LABELS[nib];

  return (
    <>
      <span
        ref={wrapRef}
        className="flex items-center rounded-card text-ink-variant has-data-checked:bg-paper-raised has-data-checked:text-accent has-data-checked:shadow-sm"
      >
        <RadioItem
          value={nib}
          aria-label={name}
          title={name}
          className="flex h-11 items-center gap-1.5 rounded-card px-2.5 transition hover:not-data-checked:text-ink focus-visible:outline-2 focus-visible:outline-accent md:h-9"
        >
          <NibIcon nib={nib} />
          <span className="hidden font-ui text-xs font-medium whitespace-nowrap min-[821px]:inline">{name}</span>
        </RadioItem>
        <button
          ref={chevronRef}
          type="button"
          aria-label={`Choose nib (${name})`}
          title={`Choose nib (${name})`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="grid h-11 w-8 place-items-center rounded-card transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent md:h-9"
        >
          <ChevronDownIcon />
        </button>
      </span>

      <Menu
        open={open}
        modal={false}
        onOpenChange={(next, details) => {
          const target = details.event.target;
          if (
            !next &&
            details.reason === "outside-press" &&
            target instanceof Node &&
            wrapRef.current?.contains(target)
          )
            return;
          setOpen(next);
        }}
      >
        <MenuPopup
          anchor={wrapRef}
          aria-label="Nib"
          finalFocus={chevronRef}
          className="flex w-56 flex-col gap-0.5 rounded-card border border-line-soft bg-paper-raised p-1 shadow-float"
          sideOffset={6}
        >
          <MenuRadioGroup value={active ? nib : ""}>
            {NOTE_NIBS.map((value) => (
              <MenuRadioItem
                key={value}
                value={value}
                onClick={() => onSelect(value)}
                className="flex items-center gap-2 rounded-card px-2 py-1.5 text-left font-ui text-xs font-medium text-ink-variant outline-none data-checked:bg-paper-low data-checked:text-accent data-highlighted:bg-paper-low data-highlighted:text-ink"
              >
                <NibIcon nib={value} />
                <span className="w-24 shrink-0">{NOTE_TOOL_LABELS[value]}</span>
                <span className="min-w-0 flex-1 rounded-sm bg-note-sheet px-1 ring-1 ring-black/15">
                  <NibSwatch nib={value} color={color} className="h-5 w-full" />
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </>
  );
}
