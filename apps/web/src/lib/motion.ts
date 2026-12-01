import { useEffect, useState } from "react";
import type { Transition } from "motion/react";

export const EASE_PAPER: readonly [number, number, number, number] = [0.2, 0.7, 0.3, 1];

export const EASE_PAPER_CSS = "cubic-bezier(0.2, 0.7, 0.3, 1)";

export const MOTION_MS = {
  hover: 300,
  refilter: 340,
  expand: 420,
  dock: 280,
  chromeOut: 600,
  chromeIn: 150,
} as const;

export const STAGGER_MS = 20;

export type MotionMoment = keyof typeof MOTION_MS;

export const MOTION_S = Object.fromEntries(Object.entries(MOTION_MS).map(([k, v]) => [k, v / 1000])) as Record<
  MotionMoment,
  number
>;

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia(REDUCED_QUERY).matches;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const mq = window.matchMedia(REDUCED_QUERY);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function useMotionTransition(moment: MotionMoment = "hover", overrides?: Transition): Transition {
  const reduced = usePrefersReducedMotion();
  return motionTransition(moment, reduced, overrides);
}

export function motionTransition(moment: MotionMoment, reduced: boolean, overrides?: Transition): Transition {
  if (reduced) return { ...overrides, duration: 0, delay: 0 };
  return { duration: MOTION_S[moment], ease: [...EASE_PAPER], ...overrides };
}

export function staggerChildren(reduced: boolean, stepMs: number = STAGGER_MS): Transition {
  return { staggerChildren: reduced ? 0 : stepMs / 1000 };
}
