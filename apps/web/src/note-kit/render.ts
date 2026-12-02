import { STROKE_VB, pageAspect, type NotePage, type TextBox } from "@ebook-reader/shared";

import { cssToken } from "./lib/tokens";
import { TEXT_LINE_HEIGHT, ruleLines, strokeLayers } from "./page-geometry";

function xmlEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function wrapLines(text: string, fontSize: number, fontFamily: string, maxWidth: number): string[] {
  const ctx = document.createElement("canvas").getContext("2d");
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (!ctx) {
      lines.push(paragraph);
      continue;
    }
    ctx.font = `${fontSize}px ${fontFamily}`;
    let current = "";
    for (const word of paragraph.split(/(\s+)/)) {
      const next = current + word;
      if (current && ctx.measureText(next).width > maxWidth) {
        lines.push(current.trimEnd());
        current = word.trimStart();
      } else {
        current = next;
      }
    }
    lines.push(current);
  }
  return lines;
}

function fontFamily(): string {
  return `${cssToken("--font-ui") || "sans-serif"}, sans-serif`;
}

export function textBoxLines(box: TextBox): number {
  return wrapLines(box.text, box.size * STROKE_VB, fontFamily(), box.w * STROKE_VB).length;
}

export function renderPageSvg(page: NotePage): string {
  const aspect = pageAspect(page);
  const w = STROKE_VB;
  const h = STROKE_VB * aspect;
  const sheet = cssToken("--note-sheet") || "#fdfcfa";
  const rule = cssToken("--note-sheet-rule") || "#d9d3c4";
  const ink = cssToken("--note-sheet-ink") || "#1a1917";
  const family = fontFamily();

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="${sheet}"/>`,
  ];

  const { horizontal, vertical } = ruleLines(page.template ?? "blank", aspect);
  if (horizontal.length || vertical.length) {
    parts.push(`<g stroke="${rule}" stroke-width="1.2">`);
    for (const y of horizontal) parts.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}"/>`);
    for (const x of vertical) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}"/>`);
    parts.push(`</g>`);
  }

  for (const stroke of page.strokes) {
    for (const layer of strokeLayers(stroke)) {
      parts.push(`<path d="${layer.d}" fill="${xmlEscape(stroke.color)}" fill-opacity="${layer.opacity}"/>`);
    }
  }

  for (const box of page.texts) {
    if (!box.text.trim()) continue;
    const size = box.size * STROKE_VB;
    const lines = wrapLines(box.text, size, family, box.w * STROKE_VB);
    let y = box.y * STROKE_VB + size * 0.94;
    for (const line of lines) {
      parts.push(
        `<text x="${box.x * STROKE_VB}" y="${y}" font-family="${xmlEscape(family)}" font-size="${size}" fill="${ink}">${xmlEscape(line)}</text>`,
      );
      y += size * TEXT_LINE_HEIGHT;
    }
  }

  parts.push(`</svg>`);
  return parts.join("");
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const PNG_WIDTH = 1400;

export async function downloadPagePng(page: NotePage, filename: string): Promise<void> {
  const svg = renderPageSvg(page);
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("The page could not be rendered"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const canvas = document.createElement("canvas");
  canvas.width = PNG_WIDTH;
  canvas.height = Math.round(PNG_WIDTH * pageAspect(page));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The page could not be rendered");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The page could not be rendered");
  downloadBlob(blob, filename);
}
