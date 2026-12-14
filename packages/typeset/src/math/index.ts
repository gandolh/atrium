/**
 * `src/math/` — one TeX math run in, one SVG plus the geometry to place it out,
 * and every failure a real Atrium `Diagnostic` (D41).
 *
 * The subsystem is deliberately narrow. It does **not** know what a paragraph
 * is, where a line breaks, what an equation is numbered, or how big an `ex` is
 * on the page — those belong to `doc/`, `layout/` and the document model, and
 * routing them through here would put page state inside a renderer that has no
 * business holding any. What it owns is exactly the three things nothing else
 * can do:
 *
 * 1. **TeX → SVG**, through MathJax (`bridge.ts`).
 * 2. **The subset gate** — refusing what the math work declared Out even where
 *    MathJax renders it clean, read off the *MathML* so macro expansion cannot
 *    hide anything (`subset.ts`).
 * 3. **The placement geometry** — baseline offset, size, viewBox (`geometry.ts`).
 *
 * ## The shape callers see
 *
 * A `MathRenderer` is built once, asynchronously, and then used synchronously:
 *
 * ```ts
 * const math = await createMathRenderer();          // once, at startup
 * const { run, diagnostics } = math.render({ tex: "x^2", display: false, at });
 * ```
 *
 * That split is not incidental. `compile()` is synchronous and MathJax's
 * `init()` is not, and the engine acquires nothing for itself — so a renderer
 * is **injected**, exactly the way `CompileOptions.fonts` is injected and for
 * exactly the same reason (`wiki/typeset.md`: "the caller owns byte
 * acquisition"). A caller that sets no math never builds one and never pays for
 * MathJax at all.
 *
 * ## `run` and `diagnostics` are exclusive
 *
 * `run` is non-null **iff** `diagnostics` is empty. There is no partial result
 * and there is deliberately no "rendered, but with a warning" state: a math run
 * this engine is not sure about must not reach a *published* PDF looking
 * confident (D38). A caller therefore branches once, on `run === null`, and
 * appends the diagnostics either way.
 */

export type { MathGeometry, MathGeometryResult, MathViewBox } from "./geometry.ts";
export { findUnresolvedSvgReferences, readMathGeometry } from "./geometry.ts";
export {
  ALLOWED_COMMANDS,
  ALLOWED_ELEMENTS,
  ALLOWED_ENVIRONMENTS,
  KNOWN_UNSUPPORTED_COMMANDS,
  KNOWN_UNSUPPORTED_ENVIRONMENTS,
  checkMathSubset,
  commandsOnly,
  headOf,
} from "./subset.ts";
export { classifyTexError, findMathmlErrors } from "./errors.ts";
export { createMathRenderer } from "./bridge.ts";
export type { MathRenderer, MathRequest, MathResult, MathRun } from "./renderer.ts";
