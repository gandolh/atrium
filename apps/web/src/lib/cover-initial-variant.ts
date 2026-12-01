/**
 * Placement + size classes for the decorative initial, spelled out as full
 * literal class names rather than built with a template literal. Tailwind's
 * compiler only picks up class names it can see literally in source, so
 * `` `text-${size}` `` would silently ship unstyled — the same trap
 * `TINT_CLASS` in `CoverCard.tsx` documents.
 *
 * Every variant sits in a bottom corner and bleeds past the foot edge, smaller than it was (D63), so the letterform
 * stays clear of the title above it and reads as ground texture rather than as a second, competing piece of text;
 * the tile's own `overflow-hidden` does the clipping.
 */
const INITIAL_VARIANTS: readonly string[] = [
  "text-7xl left-2 -bottom-3",
  "text-6xl left-2 -bottom-2",
  "text-8xl left-1 -bottom-4",
  "text-7xl right-2 -bottom-3",
  "text-6xl right-2 -bottom-2",
  "text-8xl right-1 -bottom-4",
];

function hashString(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return Math.abs(hash);
}

export function coverInitialVariant(title: string): string {
  return INITIAL_VARIANTS[hashString(title) % INITIAL_VARIANTS.length] as string;
}

export function coverInitial(title: string): string {
  return (Array.from(title.trim())[0] ?? "?").toUpperCase();
}
