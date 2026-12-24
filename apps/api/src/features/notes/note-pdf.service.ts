import fontkit from "@pdf-lib/fontkit";
import { loadLatinModernBytes } from "@ebook-reader/typeset/fonts/node";
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { getStroke } from "perfect-freehand";
import {
  STROKE_VB,
  nibPassPoints,
  pageAspect,
  strokeNibPasses,
  type NotePage,
  type Stroke,
  type TextBox,
} from "@ebook-reader/shared";

const A4_SHORT_PT = 595.28;
const A4_LONG_PT = 841.89;

interface SheetBox {
  width: number;
  height: number;
  vbToPt: number;
}

function sheetBox(notePage: NotePage): SheetBox {
  const [width, height] = notePage.orientation === "landscape" ? [A4_LONG_PT, A4_SHORT_PT] : [A4_SHORT_PT, A4_LONG_PT];
  return { width, height, vbToPt: width / STROKE_VB };
}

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
    const h = hex[1] ?? "";
    const full = h.length === 3 ? h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2) : h;
    return rgb(
      parseInt(full.slice(0, 2), 16) / 255,
      parseInt(full.slice(2, 4), 16) / 255,
      parseInt(full.slice(4, 6), 16) / 255,
    );
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (fn) {
    const clamp = (v: string) => Math.min(1, Math.max(0, Number(v) / 255));
    const [, red = "0", green = "0", blue = "0"] = fn;
    return rgb(clamp(red), clamp(green), clamp(blue));
  }
  return SHEET_INK_COLOR;
}

function outlineToPath(outline: number[][]): string {
  const first = outline[0];
  if (first === undefined) return "";
  const parts: string[] = ["M", num(first[0] ?? 0), num(first[1] ?? 0), "Q"];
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

function drawTemplate(page: PDFPage, notePage: NotePage, box: SheetBox): void {
  const template = notePage.template ?? "blank";
  if (template === "blank") return;
  const thickness = RULE_WIDTH_VB * box.vbToPt;
  const hVb = STROKE_VB * pageAspect(notePage);
  for (let y = RULE_STEP; y < hVb - 1; y += RULE_STEP) {
    const yPt = box.height - y * box.vbToPt;
    page.drawLine({
      start: { x: 0, y: yPt },
      end: { x: box.width, y: yPt },
      thickness,
      color: RULE_COLOR,
    });
  }
  if (template === "grid") {
    for (let x = RULE_STEP; x < STROKE_VB - 1; x += RULE_STEP) {
      const xPt = x * box.vbToPt;
      page.drawLine({
        start: { x: xPt, y: box.height },
        end: { x: xPt, y: 0 },
        thickness,
        color: RULE_COLOR,
      });
    }
  }
}

let sansBytes: Uint8Array | undefined;

interface TextFont {
  font: PDFFont;
  has: ReadonlySet<number>;
}

async function embedTextFont(doc: PDFDocument): Promise<TextFont> {
  sansBytes ??= loadLatinModernBytes()["lmsans10-regular"];
  if (sansBytes === undefined) throw new Error("lmsans10-regular is missing from the typesetting fonts");
  doc.registerFontkit(fontkit);
  // Whole: with `subset: true` pdf-lib writes a font that Poppler refuses, and the page stays empty.
  const font = await doc.embedFont(sansBytes, { subset: false });
  return { font, has: new Set(font.getCharacterSet()) };
}

function toFontText({ has }: TextFont, text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "\r") continue;
    out += ch === "\n" || ch === " " || has.has(ch.codePointAt(0) ?? 0) ? ch : "?";
  }
  return out;
}

function drawTextBox(page: PDFPage, box: TextBox, textFont: TextFont, sheet: SheetBox): void {
  const text = toFontText(textFont, box.text);
  if (!text.trim()) return;
  const size = box.size * sheet.width;
  page.drawText(text, {
    x: box.x * sheet.width,
    y: sheet.height - (box.y * sheet.width + BASELINE_FROM_TOP * size),
    size,
    font: textFont.font,
    color: SHEET_INK_COLOR,
    lineHeight: size * TEXT_LINE_HEIGHT,
    maxWidth: box.w * sheet.width,
  });
}

function drawNotePage(page: PDFPage, notePage: NotePage, textFont: TextFont | null, sheet: SheetBox): void {
  page.drawRectangle({
    x: 0,
    y: 0,
    width: sheet.width,
    height: sheet.height,
    color: SHEET_COLOR,
  });
  drawTemplate(page, notePage, sheet);

  for (const stroke of notePage.strokes) {
    const color = parseInkColor(stroke.color);
    for (const layer of strokeOutlineLayers(stroke)) {
      page.drawSvgPath(layer.d, {
        x: 0,
        y: sheet.height,
        scale: sheet.vbToPt,
        color,
        opacity: layer.opacity,
      });
    }
  }

  if (textFont === null) return;
  for (const box of notePage.texts) drawTextBox(page, box, textFont, sheet);
}

export async function renderNotePdf(title: string, pages: NotePage[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title || "Untitled note");
  doc.setProducer("Atrium");

  const sheets: NotePage[] = pages.length
    ? pages
    : [{ strokes: [], texts: [], template: "blank", orientation: "portrait" }];
  const hasText = sheets.some((sheet) => sheet.texts.some((box) => box.text.trim() !== ""));
  const textFont = hasText ? await embedTextFont(doc) : null;
  for (const notePage of sheets) {
    const sheet = sheetBox(notePage);
    drawNotePage(doc.addPage([sheet.width, sheet.height]), notePage, textFont, sheet);
  }
  return doc.save();
}
