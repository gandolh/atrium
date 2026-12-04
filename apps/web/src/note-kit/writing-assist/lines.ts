import type { StrokePoint } from "@ebook-reader/shared";

export interface InkLike {
  points: readonly StrokePoint[];
}

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const LINE_HEIGHT_PX = 40;
export const STROKE_WIDTH_PX = 6;
const MARGIN_PX = 6;
const MARGIN_OF_BAND = 0.05;
const MARK_OF_MEDIAN = 0.5;
const SHORT_BOX_OF_BAND = 0.25;

export function boxOf(strokes: readonly InkLike[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const stroke of strokes) {
    for (const [x, y] of stroke.points) {
      box.minX = Math.min(box.minX, x);
      box.minY = Math.min(box.minY, y);
      box.maxX = Math.max(box.maxX, x);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const upper = sorted[mid] ?? 0;
  return sorted.length % 2 ? upper : ((sorted[mid - 1] ?? upper) + upper) / 2;
}

interface Band {
  min: number;
  max: number;
  members: number[];
}

function gap(a: Band, b: Band): number {
  return Math.max(0, Math.max(a.min, b.min) - Math.min(a.max, b.max));
}

export function splitLines<S extends InkLike>(strokes: readonly S[]): S[][] {
  const spans = strokes
    .map((stroke, index) => ({ index, box: boxOf([stroke]) }))
    .filter(({ box }) => Number.isFinite(box.minY))
    .sort((a, b) => a.box.minY - b.box.minY);
  const bands: Band[] = [];
  for (const { index, box } of spans) {
    const last = bands.at(-1);
    if (last && box.minY <= last.max) {
      last.max = Math.max(last.max, box.maxY);
      last.members.push(index);
    } else {
      bands.push({ min: box.minY, max: box.maxY, members: [index] });
    }
  }
  if (!bands.length) return [];
  const typical = median(bands.flatMap((band) => band.members.map(() => band.max - band.min)));
  const isMark = (band: Band) => band.max - band.min < MARK_OF_MEDIAN * typical;
  const lines = bands.filter((band) => !isMark(band));
  for (const mark of bands.filter(isMark)) {
    let nearest: Band | undefined;
    for (const line of lines) if (!nearest || gap(line, mark) < gap(nearest, mark)) nearest = line;
    nearest?.members.push(...mark.members);
  }
  return lines.map((line) =>
    line.members.sort((a, b) => a - b).flatMap((index) => (strokes[index] ? [strokes[index]] : [])),
  );
}

export interface LineLayout {
  box: Box;
  scale: number;
  margin: number;
  width: number;
  height: number;
}

export function lineLayout(strokes: readonly InkLike[]): LineLayout {
  const box = boxOf(strokes);
  const band = box.maxY - box.minY;
  const heights = strokes.map((stroke) => {
    const own = boxOf([stroke]);
    return own.maxY - own.minY;
  });
  const tall = heights.filter((h) => h >= SHORT_BOX_OF_BAND * band);
  const typical = median(tall.length ? tall : heights);
  const reference = typical > 0 ? typical : Math.max(band, box.maxX - box.minX, 1e-3);
  const scale = LINE_HEIGHT_PX / reference;
  const margin = MARGIN_PX + MARGIN_OF_BAND * band * scale;
  return {
    box,
    scale,
    margin,
    width: Math.ceil((box.maxX - box.minX) * scale + 2 * margin),
    height: Math.ceil(band * scale + 2 * margin),
  };
}
