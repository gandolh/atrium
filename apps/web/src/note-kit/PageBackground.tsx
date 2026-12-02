import type { ReactNode } from "react";
import { STROKE_VB, type PageTemplate } from "@ebook-reader/shared";

import { ruleLines } from "./page-geometry";

const RULE_COLOR = "var(--note-sheet-rule)";

export function PageBackground({ template, aspect }: { template: PageTemplate; aspect: number }) {
  if (template === "blank") return null;
  const w = STROKE_VB;
  const h = STROKE_VB * aspect;
  const { horizontal, vertical } = ruleLines(template, aspect);
  const lines: ReactNode[] = [
    ...horizontal.map((y) => <line key={`h${y}`} x1={0} y1={y} x2={w} y2={y} />),
    ...vertical.map((x) => <line key={`v${x}`} x1={x} y1={0} x2={x} y2={h} />),
  ];
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      stroke={RULE_COLOR}
      strokeWidth={1.2}
      aria-hidden="true"
    >
      {lines}
    </svg>
  );
}
