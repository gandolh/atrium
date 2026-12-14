import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import type { MathGeometry } from "./geometry.ts";

/** One math run, as the document model hands it over. */
export interface MathRequest {
  /**
   * The TeX **between** the delimiters — `x^2`, not `$x^2$`. Stripping `$…$`,
   * `\(…\)`, `\[…\]` and the environment wrappers is the document layer's job,
   * because that is where the source positions are; by the time it reaches here
   * a run is just an expression.
   */
  tex: string;
  /**
   * Display style (`\[…\]`, `equation`, `align`) rather than inline (`$…$`).
   * This is MathJax's `{ display }` flag, and it changes the *typesetting* —
   * limit placement on `\sum`, fraction size, spacing — not merely the
   * surrounding whitespace, so it cannot be applied afterwards by the caller.
   */
  display: boolean;
  /**
   * Where the run came from. Carried rather than recomputed, because the engine foundation
   * treats a wrong line number as a bug and this subsystem has no source text
   * to recover one from.
   */
  at: SourceRef;
}

/** A math run that rendered and passed the gate. */
export interface MathRun {
  /**
   * The `<svg>…</svg>` element, serialised. Self-contained vector: explicit
   * `<path>` outlines, no `<use>`, no `<defs>`, no font to resolve — which is
   * what lets chunk 40.1's emitter be paths and transforms and nothing else.
   */
  svg: string;
  /** Echoed back so a caller holding only the run still knows which style it is. */
  display: boolean;
  /**
   * Baseline offset and size. **`verticalAlignEx`, `widthEx` and `heightEx` are
   * in `ex`** — a property of the surrounding text font at the surrounding
   * size, neither of which this subsystem knows — so the caller multiplies by
   * its own x-height to get points. `viewBox` is in the SVG's own units and is
   * what maps path coordinates onto the page.
   */
  geometry: MathGeometry;
}

export interface MathResult {
  /** Non-null exactly when `diagnostics` is empty. Never a partial render. */
  run: MathRun | null;
  diagnostics: Diagnostic[];
}

/**
 * The injectable renderer. Synchronous by design: `compile()` is, and a
 * document that had to await mid-layout would need the whole engine to become
 * async for the one stage that cannot be.
 */
export interface MathRenderer {
  render(request: MathRequest): MathResult;
}
