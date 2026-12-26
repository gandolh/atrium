import { usePinch } from "@use-gesture/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  HIGHLIGHTER_SCALE,
  STROKE_VB,
  pageAspect,
  type NoteTool,
  type Stroke,
  type StrokePoint,
  type TextBox,
} from "@ebook-reader/shared";

import { EASE_PAPER_CSS, usePrefersReducedMotion } from "./lib/motion";
import { PageBackground } from "./PageBackground";
import { strokeLayers } from "./page-geometry";
import { TextBoxView } from "./TextBoxView";
import { THICKNESS, isInkTool } from "./tools";
import type { NoteKit } from "./use-note-kit";
import { useHandwritingReader } from "./writing-assist/use-handwriting-reader";

const ERASE_RADIUS = 0.02;

const MAX_ZOOM = 4;

function roundTo(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function capturePressure(pressure: number): number {
  return pressure ? Math.max(0.001, roundTo(pressure, 3)) : 0.5;
}

export interface NoteSheetProps {
  kit: NoteKit;
}

export function NoteSheet({ kit }: NoteSheetProps) {
  const { page, tool, color, beginChange: onBeginChange, mutatePage: onMutatePage } = kit;
  const thickness = THICKNESS[kit.thicknessIndex] ?? THICKNESS[0];
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [live, setLive] = useState<StrokePoint[] | null>(null);
  const pointsRef = useRef<StrokePoint[]>([]);
  const drawing = useRef(false);
  const activePointer = useRef<number | null>(null);

  const aspect = pageAspect(page);
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const gesturing = useRef(false);
  const [animating, setAnimating] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const reader = useHandwritingReader(kit);

  const clampPan = useCallback(
    (scale: number, x: number, y: number) => {
      if (scale <= 1) return { x: 0, y: 0 };
      const h = width * aspect;
      return {
        x: Math.min(0, Math.max(-(scale - 1) * width, x)),
        y: Math.min(0, Math.max(-(scale - 1) * h, y)),
      };
    },
    [width, aspect],
  );

  const view = useMemo(
    () => ({ scale: transform.scale, ...clampPan(transform.scale, transform.x, transform.y) }),
    [transform, clampPan],
  );
  const transformRef = useRef(view);
  useLayoutEffect(() => {
    transformRef.current = view;
  }, [view]);

  usePinch(
    ({ origin: [ox, oy], offset: [scale], first, last, memo }) => {
      if (first) {
        drawing.current = false;
        activePointer.current = null;
        pointsRef.current = [];
        setLive(null);
        gesturing.current = true;
        setAnimating(false);
        const rect = ref.current?.getBoundingClientRect();
        if (!rect) return memo;
        const cur = transformRef.current;
        memo = {
          layoutLeft: rect.left - cur.x,
          layoutTop: rect.top - cur.y,
          lx: (ox - rect.left) / cur.scale,
          ly: (oy - rect.top) / cur.scale,
        };
      }
      const m = memo as { layoutLeft: number; layoutTop: number; lx: number; ly: number };
      const { x, y } = clampPan(scale, ox - m.layoutLeft - scale * m.lx, oy - m.layoutTop - scale * m.ly);
      setTransform({ scale, x, y });
      if (last) gesturing.current = false;
      return memo;
    },
    {
      target: ref,
      eventOptions: { passive: false },
      scaleBounds: { min: 1, max: MAX_ZOOM },
      from: () => [transformRef.current.scale, 0],
    },
  );

  const resetZoom = useCallback(() => {
    setAnimating(true);
    setTransform({ scale: 1, x: 0, y: 0 });
    setTimeout(() => setAnimating(false), 180);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const toNorm = useCallback((clientX: number, clientY: number): [number, number] => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    return [roundTo((clientX - rect.left) / rect.width, 4), roundTo((clientY - rect.top) / rect.width, 4)];
  }, []);

  const eraseAt = useCallback(
    (nx: number, ny: number) => {
      onMutatePage((p) => {
        const kept = p.strokes.filter(
          (s) => !s.points.some((pt) => Math.hypot(pt[0] - nx, pt[1] - ny) < ERASE_RADIUS + s.size),
        );
        return kept.length === p.strokes.length ? p : { ...p, strokes: kept };
      });
    },
    [onMutatePage],
  );

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    reader.onPointerDown();
    if (gesturing.current) return;
    if (activePointer.current !== null) return;

    if (tool === "text") {
      if ((e.target as HTMLElement).closest("[data-textbox]")) return;
      const [nx, ny] = toNorm(e.clientX, e.clientY);
      onBeginChange();
      const box: TextBox = { id: crypto.randomUUID(), x: nx, y: ny, w: 0.4, text: "", size: 0.03 };
      onMutatePage((p) => ({ ...p, texts: [...p.texts, box] }));
      return;
    }

    activePointer.current = e.pointerId;
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* non-fatal */
    }
    drawing.current = true;
    const [nx, ny] = toNorm(e.clientX, e.clientY);
    if (tool === "eraser") {
      onBeginChange();
      eraseAt(nx, ny);
      return;
    }
    const first: StrokePoint = [nx, ny, capturePressure(e.pressure)];
    pointsRef.current = [first];
    setLive([first]);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!drawing.current || e.pointerId !== activePointer.current) return;
    const coalesced = e.nativeEvent.getCoalescedEvents?.();
    const events = coalesced && coalesced.length ? coalesced : [e.nativeEvent];
    if (tool === "eraser") {
      for (const ev of events) {
        const [nx, ny] = toNorm(ev.clientX, ev.clientY);
        eraseAt(nx, ny);
      }
      return;
    }
    for (const ev of events) {
      const [nx, ny] = toNorm(ev.clientX, ev.clientY);
      pointsRef.current.push([nx, ny, capturePressure(ev.pressure)]);
    }
    setLive([...pointsRef.current]);
  }

  function endStroke() {
    const wasDrawing = drawing.current;
    drawing.current = false;
    activePointer.current = null;
    if (!wasDrawing || tool === "eraser") {
      reader.onPointerUp(null);
      return;
    }
    const pts = pointsRef.current;
    pointsRef.current = [];
    setLive(null);
    if (pts.length === 0) {
      reader.onPointerUp(null);
      return;
    }
    const inkTool: NoteTool = isInkTool(tool) ? tool : "pen";
    const size = inkTool === "highlighter" ? thickness * HIGHLIGHTER_SCALE : thickness;
    const stroke: Stroke = { tool: inkTool, color, size, points: pts };
    onBeginChange();
    onMutatePage((p) => ({ ...p, strokes: [...p.strokes, stroke] }));
    reader.onPointerUp(stroke);
  }

  const height = width * aspect;
  const zoomed = view.scale > 1.01;
  const overhang = Math.max(0, view.y + (view.scale - 1) * height);
  const tween = `180ms ${EASE_PAPER_CSS}`;

  return (
    <>
      <div
        ref={ref}
        className="relative w-full max-w-3xl shrink-0 touch-none overflow-hidden rounded-card border border-line-soft shadow-l1"
        style={{
          height,
          marginBottom: overhang,
          background: "var(--note-sheet)",
          cursor: tool === "eraser" ? "cell" : tool === "text" ? "text" : "crosshair",
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          transformOrigin: "0 0",
          transition: animating && !reducedMotion ? `transform ${tween}, margin-bottom ${tween}` : "none",
          willChange: "transform",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onPointerLeave={(e) => {
          if (drawing.current && e.pointerId === activePointer.current) endStroke();
        }}
      >
        <PageBackground template={page.template} aspect={aspect} />

        <svg
          viewBox={`0 0 ${STROKE_VB} ${STROKE_VB * aspect}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {page.strokes.map((s, i) => (
            <InkStroke key={i} stroke={s} />
          ))}
          {live && live.length > 0 && (
            <InkStroke
              stroke={{
                tool: isInkTool(tool) ? tool : "pen",
                color,
                size: tool === "highlighter" ? thickness * HIGHLIGHTER_SCALE : thickness,
                points: live,
              }}
            />
          )}
        </svg>

        {page.texts.map((box) => (
          <TextBoxView
            key={box.id}
            box={box}
            width={width}
            editable={tool === "text"}
            onBeginChange={onBeginChange}
            onChange={(patch) =>
              onMutatePage((p) => ({
                ...p,
                texts: p.texts.map((t) => (t.id === box.id ? { ...t, ...patch } : t)),
              }))
            }
            onRemove={() => onMutatePage((p) => ({ ...p, texts: p.texts.filter((t) => t.id !== box.id) }))}
          />
        ))}
      </div>

      {zoomed && (
        <button
          type="button"
          onClick={resetZoom}
          style={{ bottom: "calc(1rem + var(--bar-offset, 0px) + var(--dock-height, 0px))" }}
          className="fixed right-4 z-chrome flex items-center gap-1.5 rounded-chip border border-line-soft/60 bg-paper/95 px-3 py-1.5 font-ui text-xs font-medium text-ink-variant shadow-l1 backdrop-blur-sm transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent max-md:min-h-11 max-md:px-4"
          aria-label="Reset zoom"
        >
          <span aria-hidden="true">⤢</span> {Math.round(view.scale * 100)}%
        </button>
      )}
    </>
  );
}

function InkStroke({ stroke }: { stroke: Stroke }) {
  const layers = strokeLayers(stroke);
  return (
    <>
      {layers.map((layer, i) => (
        <path key={i} d={layer.d} fill={stroke.color} fillOpacity={layer.opacity} />
      ))}
    </>
  );
}
