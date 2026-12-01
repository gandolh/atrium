import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { getStroke } from "perfect-freehand";
import {
  PAGE_ASPECT,
  STROKE_VB,
  nibPassPoints,
  strokeNibPasses,
  type NotePage,
  type Stroke,
  type TextBox,
} from "@ebook-reader/shared";

const PAGE_WIDTH_PT = 595.28;
const PAGE_HEIGHT_PT = PAGE_WIDTH_PT * PAGE_ASPECT;

const VB_TO_PT = PAGE_WIDTH_PT / STROKE_VB;

const RULE_STEP = STROKE_VB / 24;
const RULE_WIDTH_VB = 1.2;

const SHEET_COLOR = rgb(0xfd / 255, 0xfc / 255, 0xfa / 255);
const RULE_COLOR = rgb(0xd9 / 255, 0xd3 / 255, 0xc4 / 255);
const SHEET_INK_COLOR = rgb(0x1a / 255, 0x19 / 255, 0x17 / 255);

const TEXT_LINE_HEIGHT = 1.375;
const BASELINE_FROM_TOP = 0.94;

function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  if (rounded === 0) return "0";
  const fixed = rounded.toFixed(3);
  let end = fixed.length;
  while (fixed.charCodeAt(end - 1) === 0x30) end--;
  if (fixed.charCodeAt(end - 1) === 0x2e) end--;
  return fixed.slice(0, end);
}

export function parseInkColor(css: string): RGB {
  const text = css.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const h = hex[1];
    const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
    return rgb(
      parseInt(full.slice(0, 2), 16) / 255,
      parseInt(full.slice(2, 4), 16) / 255,
      parseInt(full.slice(4, 6), 16) / 255,
    );
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (fn) {
    const clamp = (v: string) => Math.min(1, Math.max(0, Number(v) / 255));
    return rgb(clamp(fn[1]), clamp(fn[2]), clamp(fn[3]));
  }
  return SHEET_INK_COLOR;
}

function outlineToPath(outline: number[][]): string {
  if (!outline.length) return "";
  const parts: string[] = ["M", num(outline[0][0]), num(outline[0][1]), "Q"];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i] as [number, number];
    const [x1, y1] = outline[(i + 1) % outline.length] as [number, number];
    parts.push(num(x0), num(y0), num((x0 + x1) / 2), num((y0 + y1) / 2));
  }
  parts.push("Z");
  return parts.join(" ");
}

export interface StrokeLayer {
  d: string;
  opacity: number;
}

export function strokeOutlineLayers(stroke: Stroke): StrokeLayer[] {
  if (stroke.points.length === 0) return [];
  const layers: StrokeLayer[] = [];
  for (const pass of strokeNibPasses(stroke)) {
    const d = outlineToPath(getStroke(nibPassPoints(stroke.points, pass), pass.options));
    if (d) layers.push({ d, opacity: pass.opacity });
  }
  return layers;
}

export function strokeOutlinePath(stroke: Stroke): string {
  return strokeOutlineLayers(stroke)[0]?.d ?? "";
}

function drawTemplate(page: PDFPage, template: NotePage["template"]): void {
  if (template === "blank") return;
  const thickness = RULE_WIDTH_VB * VB_TO_PT;
  const hVb = STROKE_VB * PAGE_ASPECT;
  for (let y = RULE_STEP; y < hVb - 1; y += RULE_STEP) {
    const yPt = PAGE_HEIGHT_PT - y * VB_TO_PT;
    page.drawLine({
      start: { x: 0, y: yPt },
      end: { x: PAGE_WIDTH_PT, y: yPt },
      thickness,
      color: RULE_COLOR,
    });
  }
  if (template === "grid") {
    for (let x = RULE_STEP; x < STROKE_VB - 1; x += RULE_STEP) {
      const xPt = x * VB_TO_PT;
      page.drawLine({
        start: { x: xPt, y: PAGE_HEIGHT_PT },
        end: { x: xPt, y: 0 },
        thickness,
        color: RULE_COLOR,
      });
    }
  }
}

function toWinAnsi(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "\n" || ch === " ") {
      out += ch;
      continue;
    }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function drawTextBox(page: PDFPage, box: TextBox, font: PDFFont): void {
  const text = toWinAnsi(font, box.text).replace(/\r/g, "");
  if (!text.trim()) return;
  const size = box.size * PAGE_WIDTH_PT;
  page.drawText(text, {
    x: box.x * PAGE_WIDTH_PT,
    y: PAGE_HEIGHT_PT - (box.y * PAGE_WIDTH_PT + BASELINE_FROM_TOP * size),
    size,
    font,
    color: SHEET_INK_COLOR,
    lineHeight: size * TEXT_LINE_HEIGHT,
    maxWidth: box.w * PAGE_WIDTH_PT,
  });
}

function drawNotePage(page: PDFPage, notePage: NotePage, font: PDFFont): void {
  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_WIDTH_PT,
    height: PAGE_HEIGHT_PT,
    color: SHEET_COLOR,
  });
  drawTemplate(page, notePage.template ?? "blank");

  for (const stroke of notePage.strokes) {
    const color = parseInkColor(stroke.color);
    for (const layer of strokeOutlineLayers(stroke)) {
      page.drawSvgPath(layer.d, {
        x: 0,
        y: PAGE_HEIGHT_PT,
        scale: VB_TO_PT,
        color,
        opacity: layer.opacity,
      });
    }
  }

  for (const box of notePage.texts) drawTextBox(page, box, font);
}

export async function renderNotePdf(title: string, pages: NotePage[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title || "Untitled note");
  doc.setProducer("Atrium");
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const sheets: NotePage[] = pages.length ? pages : [{ strokes: [], texts: [], template: "blank" }];
  for (const notePage of sheets) {
    drawNotePage(doc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]), notePage, font);
  }
  return doc.save();
}
