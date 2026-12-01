import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createTimeline, type Timeline } from "animejs";

import { MOTION_MS, usePrefersReducedMotion } from "../../lib/motion";

export interface RailTick {
  pct: number;
  label: string;
}

export function ProgressRail({
  percent,
  totalPages,
  ticks,
  visible,
  onSeek,
}: {
  percent: number;
  totalPages?: number | null;
  ticks: RailTick[];
  visible: boolean;
  onSeek: (pct: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const timelineRef = useRef<Timeline | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const [hover, setHover] = useState<{ x: number; pct: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    if (reducedMotion) return;
    const fill = fillRef.current;
    const knob = knobRef.current;
    if (!fill || !knob) return;
    const tl = createTimeline({
      autoplay: false,
      onUpdate: (self) => {
        knob.style.left = `clamp(6px, ${self.progress * 100}%, calc(100% - 6px))`;
      },
    }).add(fill, { width: { from: "0%", to: "100%" }, duration: 100, ease: "linear" }, 0);
    timelineRef.current = tl;
    tl.seek(percent);
    return () => {
      tl.revert();
      timelineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useLayoutEffect(() => {
    if (reducedMotion || dragging) return;
    timelineRef.current?.seek(percent);
  }, [percent, dragging, reducedMotion]);

  const pctFromEvent = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
  }, []);

  const tooltipXFromEvent = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return clientX;
    const rect = el.getBoundingClientRect();
    return Math.min(rect.right, Math.max(rect.left, clientX));
  }, []);

  const chapterAt = useCallback(
    (pct: number): string | null => {
      let label: string | null = null;
      for (const t of ticks) {
        if (t.pct <= pct) label = t.label;
        else break;
      }
      return label;
    },
    [ticks],
  );

  const previewTo = useCallback(
    (pct: number) => {
      if (!reducedMotion) timelineRef.current?.seek(pct);
    },
    [reducedMotion],
  );

  const hoverLabel = hover ? chapterAt(hover.pct) : null;
  const shownPct = dragging && hover ? hover.pct : percent;

  return (
    <div
      className={`absolute inset-x-0 bottom-0 transition-opacity ease-paper ${
        hover || dragging ? "z-overlay" : "z-sticky"
      } ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
      style={{ transitionDuration: `${visible ? MOTION_MS.chromeIn : MOTION_MS.chromeOut}ms` }}
    >
      {hover && (
        <div
          className="pointer-events-none absolute bottom-5 -translate-x-1/2 rounded-card border border-reader-border bg-reader-surface px-2 py-1 text-xs whitespace-nowrap text-reader-fg shadow-l1"
          style={{ left: hover.x }}
        >
          {hoverLabel ? `${hoverLabel} · ` : ""}
          {totalPages
            ? `${Math.max(1, Math.min(totalPages, Math.round((hover.pct / 100) * totalPages)))}/${totalPages}`
            : `${Math.round(hover.pct)}%`}
        </div>
      )}

      <div
        ref={trackRef}
        role="slider"
        aria-label="Reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shownPct)}
        tabIndex={0}
        className="group relative h-6 cursor-grab touch-none outline-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const pct = pctFromEvent(e.clientX);
          setDragging(true);
          previewTo(pct);
          setHover({ x: tooltipXFromEvent(e.clientX), pct });
        }}
        onPointerMove={(e) => {
          if (!dragging && e.pointerType !== "mouse") return;
          const pct = pctFromEvent(e.clientX);
          setHover({ x: tooltipXFromEvent(e.clientX), pct });
          if (dragging) previewTo(pct);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          setDragging(false);
          if (e.pointerType !== "mouse") setHover(null);
          onSeek(pctFromEvent(e.clientX));
        }}
        onPointerCancel={() => {
          setDragging(false);
          setHover(null);
        }}
        onPointerLeave={() => {
          if (!dragging) setHover(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            const delta = e.key === "ArrowLeft" ? -2 : 2;
            onSeek(Math.min(100, Math.max(0, percent + delta)));
          }
        }}
      >
        <div
          className={`absolute inset-x-0 bottom-0 bg-reader-border transition-all duration-150 group-hover:h-[8px] group-focus-visible:h-[8px] group-focus-visible:ring-1 group-focus-visible:ring-reader-accent ${
            dragging ? "h-[8px]" : "h-[4px]"
          }`}
        >
          <div
            ref={fillRef}
            className="h-full bg-reader-accent"
            style={reducedMotion ? { width: `${shownPct}%` } : undefined}
          />
          {ticks.map((t) => (
            <span
              key={`${t.pct}-${t.label}`}
              className="absolute bottom-0 h-full w-px bg-reader-fg/25"
              style={{ left: `${t.pct}%` }}
            />
          ))}
        </div>

        <span
          ref={knobRef}
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-reader-surface bg-reader-accent shadow-sm transition-transform duration-150 group-hover:scale-110 group-focus-visible:scale-110 ${
            dragging ? "scale-125" : ""
          }`}
          style={reducedMotion ? { left: `clamp(6px, ${shownPct}%, calc(100% - 6px))` } : undefined}
        />
      </div>
    </div>
  );
}
