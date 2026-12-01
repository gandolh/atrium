import { test } from "node:test";
import assert from "node:assert/strict";
import type { CompileResult, GlyphRun, Page, PlacedItem } from "../src/index.ts";
import { compile, createLatinModernProvider } from "../src/index.ts";
import { createMathRenderer } from "../src/math/index.ts";
import type { MathRenderer } from "../src/math/index.ts";
import { loadLatinModernBytes } from "../node/fonts.ts";
import { defaultDesign } from "../src/layout/design.ts";

const fonts = createLatinModernProvider(loadLatinModernBytes());
const design = defaultDesign();
const renderer: MathRenderer = await createMathRenderer();

function project(body: string): Record<string, Uint8Array> {
  const encoder = new TextEncoder();
  return {
    "main.tex": encoder.encode(`\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`),
  };
}

function run(body: string): CompileResult {
  return compile(project(body), "main.tex", { fonts, math: renderer });
}

function runWithoutMath(body: string): CompileResult {
  return compile(project(body), "main.tex", { fonts });
}

type PlacedMathItem = Extract<PlacedItem, { kind: "math" }>;

function mathItems(result: CompileResult): PlacedMathItem[] {
  return result.pages.flatMap((page) => (page as Page).items.filter((i): i is PlacedMathItem => i.kind === "math"));
}

function glyphRuns(page: Page): GlyphRun[] {
  return page.items.filter((i): i is GlyphRun => i.kind === "glyphrun" && i.y <= design.marginTop + design.textHeight);
}

function pageText(result: CompileResult): string {
  return result.pages.flatMap((p) => glyphRuns(p as Page).map((g) => g.text)).join(" ");
}

function r(x: number): number {
  return Math.round(x * 1000) / 1000;
}

test("inline and display math reach the page as placed items, not as a clean nothing", () => {
  const result = run(
    "Before the math.\nInline $x^2 + \\alpha$ here.\n\\begin{equation}\\label{eq:one}\nE = mc^2\n\\end{equation}\nAfter, see \\ref{eq:one}.",
  );

  const placed = mathItems(result);
  assert.equal(placed.length, 2, `expected one inline and one display formula, got ${placed.length}`);

  for (const item of placed) {
    assert.ok(item.width > 0, `a placed formula has zero width: ${item.source}`);
    assert.ok(item.height > 0, `a placed formula has zero height: ${item.source}`);
  }

  const text = pageText(result);
  assert.match(text, /Before the math\./);
  assert.match(text, /\(1\)/, "the equation number should be set");
  assert.match(text, /After, see 1\./, "\\ref to the equation should resolve to its number");
});

test("a math-free document places no math items at all", () => {
  const result = run("Just prose, no mathematics anywhere in it.");
  assert.equal(mathItems(result).length, 0);
  assert.equal(result.diagnostics.length, 0);
});

test("a display is centred in the text measure", () => {
  const result = run("\\[ a + b = c \\]");
  const [display] = mathItems(result);
  assert.ok(display, "the display should be placed");

  const centre = display.x + display.width / 2;
  const measureCentre = design.marginLeft + design.textWidth / 2;
  assert.equal(
    r(centre),
    r(measureCentre),
    `display centre ${centre} should sit at the text-width centre ${measureCentre}`,
  );
});

test("inline math sits on the baseline of the line it is in, across a whole paragraph", () => {
  const filler = "The quick brown fox jumps over the lazy dog and keeps running. ";
  const body = Array.from({ length: 8 }, (_, i) => `${filler}Then $x_{${i}}$ appears. ${filler}`).join("");
  const result = run(body);

  const placed = mathItems(result);
  assert.equal(placed.length, 8, `expected 8 inline formulas, got ${placed.length}`);
  assert.ok(result.pages.length >= 1);

  for (const page of result.pages as Page[]) {
    const runs = glyphRuns(page);
    const baselines = [...new Set(runs.map((g) => r(g.y)))];
    const onThisPage = page.items.filter((i): i is PlacedMathItem => i.kind === "math");
    for (const item of onThisPage) {
      const top = item.y;
      const bottom = item.y + item.height;
      const shares = baselines.some((b) => b >= top - 0.001 && b <= bottom + 0.001);
      assert.ok(
        shares,
        `formula ${item.source} spans y ${r(top)}..${r(bottom)} and crosses no text baseline on its page ` +
          `(baselines: ${baselines.slice(0, 12).join(", ")})`,
      );
    }
  }
});

test("equation numbers are continuous across several equations", () => {
  const result = run(
    "\\begin{equation}a\\end{equation}\n\\begin{equation}b\\end{equation}\n\\begin{equation}c\\end{equation}",
  );
  const text = pageText(result);
  assert.match(text, /\(1\)/);
  assert.match(text, /\(2\)/);
  assert.match(text, /\(3\)/);
  assert.equal(mathItems(result).length, 3);
});

test("a starred display is set, and carries no number", () => {
  const result = run("\\begin{equation*}a = b\\end{equation*}");
  assert.equal(mathItems(result).length, 1, "the formula is still set");
  assert.doesNotMatch(pageText(result), /\(1\)/, "a starred equation takes no number");
});

test("the equation counter and \\ref agree, and \\ref prints the bare number", () => {
  const result = run(
    "\\begin{equation}\\label{a}x\\end{equation}\n\\begin{equation}\\label{b}y\\end{equation}\nSee \\ref{a} and \\ref{b}.",
  );
  const text = pageText(result);
  assert.match(text, /\(1\)/);
  assert.match(text, /\(2\)/);
  assert.match(text, /See 1 and 2\./);
});

test("a display wider than the text width is a diagnostic, not a silent overrun", () => {
  const wide = Array.from({ length: 40 }, (_, i) => `x_{${i}}+`).join("");
  const result = run(`\\[ ${wide} y \\]`);

  const overfull = result.diagnostics.filter((d) => d.code === "overfull-box");
  assert.equal(
    overfull.length,
    1,
    `expected one overfull-box diagnostic, got ${result.diagnostics.length} diagnostics`,
  );
  assert.equal(overfull[0]!.severity, "warning", "an overrun is visible and fixable, so it warns rather than refusing");
  assert.match(overfull[0]!.message, /wider than/);

  assert.equal(mathItems(result).length, 1, "an overrunning display is still set");
});

test("math with no renderer supplied is an error, not a silent drop", () => {
  const result = runWithoutMath("Inline $x^2$ here.");
  assert.equal(mathItems(result).length, 0);
  assert.ok(
    result.diagnostics.some((d) => d.severity === "error"),
    `expected an error when math is present and no renderer was supplied, got: ${JSON.stringify(
      result.diagnostics.map((d) => `${d.severity} ${d.code}`),
    )}`,
  );
});

test("a prose-only document still compiles with no renderer supplied", () => {
  const result = runWithoutMath("Prose only, no mathematics.");
  assert.equal(result.diagnostics.length, 0);
  assert.ok(result.pdf !== null);
});

test("per-line numbering in a multi-line display is reported, not quietly skipped", () => {
  const result = run("\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}");
  const said = result.diagnostics.filter((d) => d.code === "unsupported");
  assert.equal(said.length, 1, "the gap must be reported at the display's own line");
  assert.match(said[0]!.message, /multi-line display/);
  assert.equal(mathItems(result).length, 1, "the display itself is still set");
});

test("an unnumbered multi-line display sets cleanly", () => {
  const result = run("\\begin{align*}\na &= b \\\\\nc &= d\n\\end{align*}");
  assert.equal(result.diagnostics.length, 0, JSON.stringify(result.diagnostics.map((d) => d.message)));
  assert.equal(mathItems(result).length, 1);
});

test("the widening did not become 'accept whatever MathJax renders'", () => {
  for (const [body, name] of [
    ["$\\mathfrak{g}$", "\\mathfrak"],
    ["$\\mathsf{A}$", "\\mathsf"],
    ["$\\mathtt{x}$", "\\mathtt"],
  ] as const) {
    const diagnostics = run(body).diagnostics;
    assert.ok(
      diagnostics.some((d) => d.code === "unsupported"),
      `${name} should still report unsupported, got: ${JSON.stringify(diagnostics.map((d) => d.code))}`,
    );
  }
});

test("the four admitted on 2026-08-29 render, and \\boldsymbol never reads as undefined", () => {
  for (const body of [
    "\\begin{gather*}a = b \\\\ c = d\\end{gather*}",
    "$\\displaystyle\\frac{a}{b}$",
    "$\\boldsymbol{\\alpha}$",
  ]) {
    const result = run(body);
    assert.deepEqual(result.diagnostics, [], `${body} should set clean`);
    assert.ok(mathItems(result).length > 0, `${body} should actually place something`);
  }
});
