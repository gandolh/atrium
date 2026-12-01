export function cssToken(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export type ThemeName = "light" | "sepia" | "dark";

export interface ThemePalette {
  bg: string;
  fg: string;
  surface: string;
  border: string;
  accent: string;
}

export function themePalette(theme: ThemeName): ThemePalette {
  return {
    bg: cssToken(`--theme-${theme}-bg`),
    fg: cssToken(`--theme-${theme}-fg`),
    surface: cssToken(`--theme-${theme}-surface`),
    border: cssToken(`--theme-${theme}-border`),
    accent: cssToken(`--theme-${theme}-accent`),
  };
}
