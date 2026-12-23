import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "./components/ui/Popover";
import { Slider } from "./components/ui/Slider";
import { hexToHsv, hsvToHex, isHexColor, type Hsv } from "./color";

const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360].map((h) => `hsl(${h} 100% 50%)`).join(", ");
const RING = `conic-gradient(${HUE_STOPS})`;
const START: Hsv = { h: 210, s: 0.6, v: 1 };

function ColorWheel({ hsv, onChange }: { hsv: Hsv; onChange: (next: Hsv) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const angle = (hsv.h * Math.PI) / 180;
  const left = 50 + Math.sin(angle) * hsv.s * 50;
  const top = 50 - Math.cos(angle) * hsv.s * 50;

  const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const h = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    const s = Math.min(1, Math.hypot(dx, dy) / (rect.width / 2));
    onChange({ h, s, v: hsv.v });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const big = event.shiftKey ? 6 : 1;
    let { h, s } = hsv;
    if (event.key === "ArrowLeft") h = (h - 5 * big + 360) % 360;
    else if (event.key === "ArrowRight") h = (h + 5 * big) % 360;
    else if (event.key === "ArrowUp") s = Math.min(1, s + 0.05 * big);
    else if (event.key === "ArrowDown") s = Math.max(0, s - 0.05 * big);
    else return;
    event.preventDefault();
    onChange({ h, s, v: hsv.v });
  };

  const dim = `rgb(0 0 0 / ${1 - hsv.v})`;
  return (
    <div
      ref={ref}
      className="relative mx-auto size-44 touch-none rounded-full"
      style={{
        background: `linear-gradient(${dim}, ${dim}), radial-gradient(closest-side, #fff, rgb(255 255 255 / 0)), ${RING}`,
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        fromPointer(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event);
      }}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label="Colour wheel"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={`Hue ${Math.round(hsv.h)} degrees, saturation ${Math.round(hsv.s * 100)} percent`}
        onKeyDown={onKeyDown}
        className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-float ring-1 ring-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ left: `${left}%`, top: `${top}%`, background: hsvToHex(hsv) }}
      />
    </div>
  );
}

export interface CustomColorSwatchProps {
  color: string | null;
  active: boolean;
  onPick: (hex: string) => void;
  onActivate: () => void;
}

export function CustomColorSwatch({ color, active, onPick, onActivate }: CustomColorSwatchProps) {
  const [hsv, setHsv] = useState<Hsv>(() => (color ? hexToHsv(color) : null) ?? START);
  const [draft, setDraft] = useState(color ?? hsvToHex(START));
  const [bad, setBad] = useState(false);

  const [seen, setSeen] = useState(color);
  if (color !== seen) {
    setSeen(color);
    const next = color && hsvToHex(hsv) !== color ? hexToHsv(color) : null;
    if (next) {
      setHsv(next);
      setDraft(color ?? "");
      setBad(false);
    }
  }

  const apply = (next: Hsv) => {
    const hex = hsvToHex(next);
    setHsv(next);
    setDraft(hex);
    setBad(false);
    onPick(hex);
  };

  return (
    <Popover onOpenChange={(open) => open && color && onActivate()}>
      <PopoverTrigger
        aria-label="Custom colour"
        title="Custom colour"
        className="group grid h-11 w-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent md:h-6 md:w-6"
      >
        <span
          data-active={active || undefined}
          className="block size-6 rounded-full p-[3px] ring-1 ring-black/10 transition group-data-popup-open:outline-2 group-data-popup-open:outline-offset-2 group-data-popup-open:outline-accent data-active:outline-2 data-active:outline-offset-2 data-active:outline-accent"
          style={{ background: RING }}
        >
          <span
            className="block size-full rounded-full bg-paper-raised"
            style={color ? { background: color } : undefined}
          />
        </span>
      </PopoverTrigger>
      <PopoverPopup
        align="start"
        className="flex w-60 max-w-[calc(100vw-1rem)] flex-col gap-3 rounded-card border border-line-soft bg-paper-raised p-3 shadow-float"
      >
        <PopoverTitle className="font-ui text-xs font-medium text-ink-variant">Custom colour</PopoverTitle>
        <ColorWheel hsv={hsv} onChange={apply} />
        <Slider
          label="Brightness"
          value={Math.round(hsv.v * 100)}
          min={0}
          max={100}
          format={(v) => `${v}%`}
          onValueChange={(v) => apply({ ...hsv, v: v / 100 })}
        />
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-8 shrink-0 rounded-full ring-1 ring-black/15"
            style={{ background: hsvToHex(hsv) }}
          />
          <input
            aria-label="Hex colour"
            aria-invalid={bad}
            aria-describedby={bad ? "note-hex-error" : undefined}
            value={draft}
            spellCheck={false}
            maxLength={7}
            onChange={(event) => {
              const text = event.target.value.trim();
              setDraft(text);
              const next = isHexColor(text) ? hexToHsv(text) : null;
              setBad(!next);
              if (next) {
                setHsv(next);
                onPick(text.toLowerCase());
              }
            }}
            onBlur={() => {
              setDraft(hsvToHex(hsv));
              setBad(false);
            }}
            className="h-9 min-w-0 flex-1 rounded-card border border-line-soft bg-paper px-2 font-code text-sm text-ink outline-none focus-visible:border-accent aria-invalid:border-danger max-[820px]:text-input-phone"
          />
        </div>
        {bad ? (
          <p id="note-hex-error" role="alert" className="font-ui text-xs text-danger">
            Use six hex digits, like #2f5486.
          </p>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
