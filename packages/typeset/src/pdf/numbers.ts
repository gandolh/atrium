const GRID = 100_000;

/** The value a renderer will actually see after `formatNumber` writes it. */
export function roundToOutput(value: number): number {
  return Math.round(value * GRID) / GRID;
}

/** Shortest exact decimal for `roundToOutput(value)`; `-0` and `0` both give `"0"`. */
export function formatNumber(value: number): string {
  const rounded = roundToOutput(value);
  if (rounded === 0) return "0";

  const fixed = rounded.toFixed(5);
  let end = fixed.length;
  while (fixed.charCodeAt(end - 1) === 0x30) end--;
  if (fixed.charCodeAt(end - 1) === 0x2e) end--;
  return fixed.slice(0, end);
}

/** `points = fontUnits * 1000 / unitsPerEm` — PDF glyph space is always 1/1000 em. */
export function toGlyphSpace(fontUnits: number, unitsPerEm: number): number {
  return (fontUnits * 1000) / unitsPerEm;
}
