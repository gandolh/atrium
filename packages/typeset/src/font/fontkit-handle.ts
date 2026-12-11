import * as fontkit from "fontkit";
import type { FontkitFont, FontkitGlyph } from "fontkit";
import { scaleToPoints } from "./handle.ts";
import type { FontHandle, PositionedGlyph, ShapedText } from "./handle.ts";

const KERN_ONLY: Readonly<Record<string, boolean>> = {
  kern: true,
  liga: false,
  rlig: false,
  clig: false,
  dlig: false,
  hlig: false,
  calt: false,
};

class FontkitHandle implements FontHandle {
  readonly id: string;
  readonly postscriptName: string;
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly xHeight: number;
  readonly capHeight: number;
  readonly data: Uint8Array;

  /**
   * The instance every `shape()` goes through. It is kept apart from
   * `glyphFont` because fontkit caches `Glyph` objects by id together with the
   * code points of whichever lookup created them first: one `getGlyph(id)` call
   * from `advanceWidth()` would poison that id with an empty code-point list
   * and quietly corrupt every later cluster index for the same glyph.
   */
  private readonly shapingFont: FontkitFont;
  /** Lazily parsed twin for the id-addressed queries, for the reason above. */
  private glyphFontCache: FontkitFont | null = null;

  constructor(id: string, data: Uint8Array) {
    const font = fontkit.create(data);
    this.id = id;
    this.data = data;
    this.shapingFont = font;
    this.postscriptName = font.postscriptName ?? id;
    this.unitsPerEm = font.unitsPerEm;
    this.ascent = font.ascent;
    this.descent = Math.abs(font.descent);
    this.lineGap = font.lineGap;
    this.xHeight = font.xHeight || outlineTop(font, 0x78);
    this.capHeight = font.capHeight || outlineTop(font, 0x48);
  }

  private get glyphFont(): FontkitFont {
    return (this.glyphFontCache ??= fontkit.create(this.data));
  }

  glyphsForString(text: string): number[] {
    return this.shapingFont.layout(text).glyphs.map((glyph) => glyph.id);
  }

  advanceWidth(glyphId: number): number {
    return this.glyphFont.getGlyph(glyphId).advanceWidth;
  }

  kern(leftGlyphId: number, rightGlyphId: number): number {
    const font = this.glyphFont;
    const left = font.getGlyph(leftGlyphId);
    const run = font.layout([left, font.getGlyph(rightGlyphId)], KERN_ONLY);
    if (run.glyphs.length !== 2) return 0;
    if (run.glyphs[0]?.id !== leftGlyphId || run.glyphs[1]?.id !== rightGlyphId) return 0;
    return (run.positions[0]?.xAdvance ?? left.advanceWidth) - left.advanceWidth;
  }

  shape(text: string, size: number): ShapedText {
    let run = this.shapingFont.layout(text);
    let clusters = clustersFor(text, run.glyphs);

    if (clusters === null) {
      clearGlyphCache(this.shapingFont);
      run = this.shapingFont.layout(text);
      clusters = clustersFor(text, run.glyphs) ?? spreadClusters(text, run.glyphs.length);
    }

    const upem = this.unitsPerEm;
    const glyphs: PositionedGlyph[] = [];
    let width = 0;
    let height = 0;
    let depth = 0;

    for (let i = 0; i < run.glyphs.length; i++) {
      const glyph = run.glyphs[i];
      const position = run.positions[i];
      if (glyph === undefined || position === undefined)
        throw new Error(`the shaper returned no glyph or position for index ${i}`);
      const advance = scaleToPoints(position.xAdvance, size, upem);
      const yOffset = scaleToPoints(position.yOffset, size, upem);

      glyphs.push({
        id: glyph.id,
        advance,
        xOffset: scaleToPoints(position.xOffset, size, upem),
        yOffset,
        cluster: clusters[i] ?? 0,
      });

      width += advance;

      const { minY, maxY } = glyph.bbox;
      if (Number.isFinite(maxY)) height = Math.max(height, scaleToPoints(maxY, size, upem) + yOffset);
      if (Number.isFinite(minY)) depth = Math.max(depth, -(scaleToPoints(minY, size, upem) + yOffset));
    }

    return { glyphs, width, height, depth };
  }
}

/**
 * Build a handle over already-loaded font bytes.
 *
 * `id` is *chosen by the caller and printed verbatim into golden dumps*, so it
 * must be stable across runs, platforms and font refreshes. `latin-modern.ts`
 * uses the upstream filename stem for exactly that reason.
 *
 * `data` is retained by reference and handed back through `handle.data` for PDF
 * embedding; do not mutate it afterwards.
 */
export function createFontHandle(id: string, data: Uint8Array): FontHandle {
  return new FontkitHandle(id, data);
}

function outlineTop(font: FontkitFont, codePoint: number): number {
  if (!font.hasGlyphForCodePoint(codePoint)) return 0;
  const { maxY } = font.glyphForCodePoint(codePoint).bbox;
  return Number.isFinite(maxY) ? maxY : 0;
}

function clustersFor(text: string, glyphs: readonly FontkitGlyph[]): number[] | null {
  const starts = codePointStarts(text);
  const clusters: number[] = [];
  let consumed = 0;

  for (const glyph of glyphs) {
    if (consumed >= starts.length) return null;
    const start = starts[consumed];
    if (start === undefined) return null;
    clusters.push(start);
    consumed += Math.max(1, glyph.codePoints.length);
  }

  return consumed === starts.length ? clusters : null;
}

function codePointStarts(text: string): number[] {
  const starts: number[] = [];
  for (let i = 0; i < text.length;) {
    starts.push(i);
    i += (text.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
  }
  return starts;
}

function spreadClusters(text: string, count: number): number[] {
  const starts = codePointStarts(text);
  if (starts.length === 0 || count === 0) return new Array<number>(count).fill(0);
  return Array.from(
    { length: count },
    (_, i) => starts[Math.min(starts.length - 1, Math.floor((i * starts.length) / count))] ?? 0,
  );
}

function clearGlyphCache(font: FontkitFont): void {
  const internals = font as unknown as { _glyphs?: unknown };
  if (typeof internals._glyphs === "object" && internals._glyphs !== null) {
    internals._glyphs = {};
  }
}
