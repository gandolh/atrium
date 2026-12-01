import { createContext, useContext } from "react";
import { useRouterState } from "@tanstack/react-router";

export type ShellChrome = "full" | "bar" | "none";

export function useShellChrome(): ShellChrome {
  const { pathname, project } = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      project: (s.location.search as { project?: string }).project,
    }),
  });
  if (pathname.startsWith("/read")) return "none";
  if (pathname.startsWith("/latex") && project) return "bar";
  return "full";
}

export interface ShellSlot {
  slot: HTMLElement | null;
  chrome: ShellChrome;
}

export const ShellSlotContext = createContext<ShellSlot>({ slot: null, chrome: "none" });

export function useShellSlot(): ShellSlot {
  return useContext(ShellSlotContext);
}
