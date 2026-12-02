import type { PageOrientation } from "@ebook-reader/shared";

export const LANDSCAPE_REFUSED =
  "Writing in the lower half would fall off a landscape page. Add a new page for landscape.";

export const REFUSAL_VISIBLE_MS = 4000;

export function isRefused(value: PageOrientation, current: PageOrientation, canTurnLandscape: boolean): boolean {
  return value === "landscape" && current !== "landscape" && !canTurnLandscape;
}

export function pickOrientation(
  value: PageOrientation,
  current: PageOrientation,
  canTurnLandscape: boolean,
): { apply: boolean; reason: string | null } {
  if (isRefused(value, current, canTurnLandscape)) return { apply: false, reason: LANDSCAPE_REFUSED };
  return { apply: true, reason: null };
}
