import { useCallback, useEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;
export const SPLIT_DEFAULT = 50;
const SPLIT_STEP = 5;
const STORAGE_KEY = "atrium.latex.split";

function clamp(value: number): number {
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value * 10) / 10));
}

function readShare(): number {
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(raw) && raw > 0 ? clamp(raw) : SPLIT_DEFAULT;
  } catch {
    return SPLIT_DEFAULT;
  }
}

export function useSplitShare() {
  const [share, setShare] = useState(readShare);
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(share));
    } catch {
      return;
    }
  }, [share]);
  const set = useCallback((next: number) => setShare(clamp(next)), []);
  const reset = useCallback(() => setShare(SPLIT_DEFAULT), []);
  return { share, set, reset };
}

export function SplitHandle({
  share,
  onChange,
  onReset,
  containerRef,
}: {
  share: number;
  onChange: (next: number) => void;
  onReset: () => void;
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const [dragging, setDragging] = useState(false);

  const moveTo = (clientX: number) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    onChange(((clientX - box.left) / box.width) * 100);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging) moveTo(event.clientX);
  };
  const stopDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next =
      event.key === "ArrowLeft"
        ? share - SPLIT_STEP
        : event.key === "ArrowRight"
          ? share + SPLIT_STEP
          : event.key === "Home"
            ? SPLIT_MIN
            : event.key === "End"
              ? SPLIT_MAX
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the source and the preview"
      aria-valuenow={Math.round(share)}
      aria-valuemin={SPLIT_MIN}
      aria-valuemax={SPLIT_MAX}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      className="group relative z-10 -mx-1 hidden w-2 shrink-0 cursor-col-resize touch-none outline-none select-none md:block"
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors motion-reduce:transition-none ${
          dragging ? "bg-accent" : "bg-line-soft/60 group-hover:bg-accent group-focus-visible:bg-accent"
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute top-1/2 left-1/2 h-10 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-outline transition-opacity motion-reduce:transition-none ${
          dragging ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        }`}
      />
    </div>
  );
}
