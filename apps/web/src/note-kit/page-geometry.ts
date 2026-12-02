import { getStroke } from "perfect-freehand";
import {
  PAGE_ASPECT,
  STROKE_VB,
  nibPassPoints,
  strokeNibPasses,
  type NotePage,
  type PageTemplate,
  type Stroke,
  type TextBox,
} from "@ebook-reader/shared";

const RULE_STEP = STROKE_VB / 24;

function outlineToPath(outline: number[][]): string {
  if (!outline.length) return "";
  const d = outline.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ["M", ...outline[0], "Q"] as (string | number)[],
  );
  d.push("Z");
  return d.join(" ");
}

type StrokeLayer = { d: string; opacity: number };

export function strokeLayers(stroke: Stroke): StrokeLayer[] {
  if (stroke.points.length === 0) return [];
  const layers: StrokeLayer[] = [];
  for (const pass of strokeNibPasses(stroke)) {
    const d = outlineToPath(getStroke(nibPassPoints(stroke.points, pass), pass.options));
    if (d) layers.push({ d, opacity: pass.opacity });
  }
  return layers;
}

export function ruleLines(template: PageTemplate, aspect: number): { horizontal: number[]; vertical: number[] } {
  const horizontal: number[] = [];
  const vertical: number[] = [];
  if (template === "blank") return { horizontal, vertical };
  const h = STROKE_VB * aspect;
  for (let y = RULE_STEP; y < h - 1; y += RULE_STEP) horizontal.push(y);
  if (template === "grid") {
    for (let x = RULE_STEP; x < STROKE_VB - 1; x += RULE_STEP) vertical.push(x);
  }
  return { horizontal, vertical };
}

export const TEXT_LINE_HEIGHT = 1.375;

const LANDSCAPE_FOOT = 1 / PAGE_ASPECT;

function writtenLines(box: TextBox): number {
  return box.text.split("\n").length;
}

/**
 * Whether a portrait page can turn landscape without losing anything: every
 * stroke point sits a whole stroke width above the landscape page's foot (the
 * width covers the pencil's grain), and every text box with text ends above it.
 * `lines` counts a box's lines; the editor passes one that measures wrapping.
 */
export function fitsLandscape(page: NotePage, lines: (box: TextBox) => number = writtenLines): boolean {
  for (const stroke of page.strokes) {
    if (stroke.points.some((point) => point[1] + stroke.size > LANDSCAPE_FOOT)) return false;
  }
  return page.texts.every(
    (box) => !box.text.trim() || box.y + lines(box) * box.size * TEXT_LINE_HEIGHT <= LANDSCAPE_FOOT,
  );
}
