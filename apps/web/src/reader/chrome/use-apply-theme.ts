import { useEffect, useSyncExternalStore } from "react";

import { useReaderStore, type Theme } from "../../store/reader-store";

export type ResolvedTheme = Exclude<Theme, "system">;

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeToSystem(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const systemPrefersDark = () => window.matchMedia(DARK_QUERY).matches;

export function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme !== "system") return theme;
  return systemPrefersDark() ? "dark" : "light";
}

export function useResolvedTheme(): ResolvedTheme {
  const theme = useReaderStore((s) => s.theme);
  const systemDark = useSyncExternalStore(subscribeToSystem, systemPrefersDark, () => false);
  if (theme === "system") return systemDark ? "dark" : "light";
  return theme;
}

export function useApplyTheme(target?: HTMLElement | null) {
  const theme = useResolvedTheme();

  useEffect(() => {
    const el = target ?? document.documentElement;
    const previous = el.getAttribute("data-theme");
    el.setAttribute("data-theme", theme);
    return () => {
      if (previous === null) el.removeAttribute("data-theme");
      else el.setAttribute("data-theme", previous);
    };
  }, [theme, target]);
}
