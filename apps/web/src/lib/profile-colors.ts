import { PROFILE_COLORS, type ProfileColor } from "@ebook-reader/shared";

/**
 * Colour → Tailwind background class, spelled out as full literal class names
 * rather than built with a template literal. Tailwind's compiler only sees
 * class names that appear literally in source, so `` `bg-tint-${color}` ``
 * would silently ship unstyled — the same trap CoverCard.tsx documents.
 */
export const PROFILE_TINT_CLASS: Record<ProfileColor, string> = {
  cream: "bg-tint-book",
  rose: "bg-tint-music",
  sky: "bg-tint-video",
  mint: "bg-tint-note",
};

export const PROFILE_TINT_VAR: Record<ProfileColor, string> = {
  cream: "--tint-book",
  rose: "--tint-music",
  sky: "--tint-video",
  mint: "--tint-note",
};

export const PROFILE_COLOR_LABEL: Record<ProfileColor, string> = {
  cream: "Cream",
  rose: "Rose",
  sky: "Sky",
  mint: "Mint",
};

export function profileTintClass(color: ProfileColor): string {
  return PROFILE_TINT_CLASS[color];
}

export function suggestProfileColor(taken: readonly ProfileColor[]): ProfileColor {
  return PROFILE_COLORS.find((c) => !taken.includes(c)) ?? PROFILE_COLORS[0];
}
