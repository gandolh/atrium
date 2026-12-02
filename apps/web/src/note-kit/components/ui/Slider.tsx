import { Slider as BaseSlider } from "@base-ui/react/slider";

import { cn } from "../../lib/cn";

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
  format?: (value: number) => string;
  className?: string;
}

export function Slider({ label, value, min, max, step = 1, onValueChange, format, className }: SliderProps) {
  return (
    <BaseSlider.Root
      value={value}
      min={min}
      max={max}
      step={step}
      onValueChange={(next) => {
        if (typeof next === "number") onValueChange(next);
      }}
    >
      <div className={cn("mb-1 flex items-center justify-between font-ui text-xs text-ink-variant", className)}>
        <BaseSlider.Label>{label}</BaseSlider.Label>
        <span className="tabular-nums">{format ? format(value) : value}</span>
      </div>
      <BaseSlider.Control className="flex h-8 w-full items-center">
        <BaseSlider.Track className="h-1.5 w-full rounded-full bg-line-soft">
          <BaseSlider.Indicator className="rounded-full bg-accent" />
          <BaseSlider.Thumb className="size-5 rounded-full border border-line bg-paper-raised shadow-sm outline-none focus-visible:outline-2 focus-visible:outline-accent" />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}
