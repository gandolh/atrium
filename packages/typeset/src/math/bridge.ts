import type { MathJaxInstance } from "mathjax";
import { error } from "../diagnostics.ts";
import { classifyTexError, findMathmlErrors } from "./errors.ts";
import { findUnresolvedSvgReferences, readMathGeometry } from "./geometry.ts";
import { checkMathSubset } from "./subset.ts";
import type { MathRenderer, MathRequest, MathResult } from "./renderer.ts";

const LOADED_COMPONENTS = ["input/tex", "output/svg", "[tex]/boldsymbol"] as const;

const ADDED_PACKAGES = ["boldsymbol"] as const;

const DROPPED_PACKAGES = ["noundefined", "require", "autoload"] as const;

const SVG_OPTIONS = { fontCache: "none", linebreaks: { inline: false } } as const;

const FONT_WARMUP =
  "\\mathbb{R}\\mathcal{L}\\wp\\Re\\Im\\ell\\diamondsuit\\perp\\nleq\\rightsquigarrow" +
  "\\varepsilon\\hat{x}\\left\\langle x\\right\\rangle\\sum\\triangle" +
  "\\text{caf\u00e9 na\u00efve Stra\u00dfe \u00c5ngstr\u00f6m \u0153uvre \u00a3100 \u00a9 \u2020}";

/**
 * Build a renderer. Async once, per process — `init()` reads MathJax's
 * components off disk, and calling it a second time with the same config
 * returns the same instance rather than doing the work twice.
 *
 * Nothing here throws for a *document* reason. It can still reject if MathJax
 * itself cannot be loaded at all, which is a deployment problem and not
 * something a diagnostic can usefully describe.
 */
export async function createMathRenderer(): Promise<MathRenderer> {
  const { init } = await import("mathjax");

  const captured: string[] = [];

  const mathjax: MathJaxInstance = await init({
    loader: { load: LOADED_COMPONENTS },
    svg: SVG_OPTIONS,
    tex: {
      packages: { "[-]": DROPPED_PACKAGES, "[+]": ADDED_PACKAGES },
      formatError: (jax, texError) => {
        captured.push(texError.message);
        return jax.formatError(texError);
      },
    },
  });

  const adaptor = mathjax.startup.adaptor;

  await mathjax.tex2svgPromise(FONT_WARMUP, { display: true });
  await mathjax.tex2svgPromise(FONT_WARMUP, { display: false });
  captured.length = 0;

  const drain = (): string[] => captured.splice(0, captured.length);

  return {
    render(request: MathRequest): MathResult {
      const { tex, display, at } = request;

      drain();
      let mathml: string;
      try {
        mathml = mathjax.tex2mml(tex, { display });
      } catch (cause) {
        return { run: null, diagnostics: [classifyTexError(messageOf(cause), at)] };
      }

      const texErrors = dedupe([...drain(), ...findMathmlErrors(mathml)]);
      if (texErrors.length > 0) {
        return { run: null, diagnostics: texErrors.map((message) => classifyTexError(message, at)) };
      }

      const gated = checkMathSubset(mathml, at);
      if (gated.length > 0) return { run: null, diagnostics: gated };

      drain();
      let container: unknown;
      try {
        container = mathjax.tex2svg(tex, { display });
      } catch (cause) {
        return { run: null, diagnostics: [classifyTexError(messageOf(cause), at)] };
      }
      const svgErrors = drain();
      if (svgErrors.length > 0) {
        return {
          run: null,
          diagnostics: [
            error("internal", at, `MathJax set this run as MathML but failed to draw it: ${svgErrors.join("; ")}`),
          ],
        };
      }

      const children = adaptor.childNodes(container);
      const svgNode = children[0];
      if (children.length !== 1 || svgNode === undefined) {
        return {
          run: null,
          diagnostics: [
            error(
              "internal",
              at,
              `MathJax's container held ${children.length} children where exactly one <svg> was expected`,
            ),
          ],
        };
      }
      const svg = adaptor.outerHTML(svgNode);

      const unresolved = findUnresolvedSvgReferences(svg);
      if (unresolved.length > 0) {
        return {
          run: null,
          diagnostics: [
            error(
              "internal",
              at,
              `MathJax emitted ${unresolved.join(" and ")} despite fontCache:"none"; the SVG emitter resolves neither`,
            ),
          ],
        };
      }

      const { geometry, diagnostics } = readMathGeometry(svg, at);
      if (geometry === null) return { run: null, diagnostics };

      return { run: { svg, display, geometry }, diagnostics: [] };
    },
  };
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function dedupe(messages: readonly string[]): string[] {
  return [...new Set(messages)];
}
