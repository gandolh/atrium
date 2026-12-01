import { test } from "node:test";
import assert from "node:assert/strict";
import type { CompileResult, Diagnostic } from "../src/index.ts";
import { compile, createLatinModernProvider } from "../src/index.ts";
import { loadLatinModernBytes } from "../node/fonts.ts";

const fonts = createLatinModernProvider(loadLatinModernBytes());
const encoder = new TextEncoder();

function encode(text: string): Uint8Array {
  return encoder.encode(text);
}

function compileSource(src: string): CompileResult {
  return compile({ "main.tex": encode(src) }, "main.tex", { fonts });
}

function doc(body: string): string {
  return `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;
}

function unsupportedFor(result: CompileResult, construct: string): Diagnostic | undefined {
  return result.diagnostics.find((d) => d.code === "unsupported" && d.construct === construct);
}

const BOOKTABS_COMMANDS = ["toprule", "midrule", "bottomrule", "cmidrule"];

test("every booktabs rule command reports `unsupported`, naming the package", () => {
  for (const name of BOOKTABS_COMMANDS) {
    const result = compileSource(doc(`\\${name}`));
    const hit = unsupportedFor(result, `\\${name}`);
    assert.ok(hit !== undefined, `\\${name} did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
    assert.equal(hit.severity, "error");
    assert.match(hit.message, /booktabs/);
  }
});

test("\\multirow reports `unsupported`, naming the package", () => {
  const result = compileSource(doc("\\multirow"));
  const hit = unsupportedFor(result, "\\multirow");
  assert.ok(hit !== undefined, `did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(hit.severity, "error");
  assert.match(hit.message, /multirow/);
});

test("the subcaption package's \\subcaption command reports `unsupported`, naming the package", () => {
  const result = compileSource(doc("\\subcaption{x}"));
  const hit = unsupportedFor(result, "\\subcaption");
  assert.ok(hit !== undefined, `did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(hit.severity, "error");
  assert.match(hit.message, /subcaption/);
});

test("subfigure inside a figure reports `unsupported` naming the subcaption package, and the emptied figure warns separately", () => {
  const result = compileSource(
    doc("\\begin{figure}\n\\begin{subfigure}{0.5\\textwidth}\nx\n\\end{subfigure}\n\\end{figure}"),
  );
  const sub = unsupportedFor(result, "subfigure");
  assert.ok(sub !== undefined, `did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(sub.severity, "error");
  assert.match(sub.message, /subcaption/);

  const empty = result.diagnostics.find((d) => d.code === "syntax" && d.construct === "figure");
  assert.ok(
    empty !== undefined,
    `the enclosing figure did not warn about being empty — got: ${JSON.stringify(result.diagnostics)}`,
  );
  assert.equal(empty.severity, "warning");
  assert.match(empty.message, /empty/);
});

test("\\rotatebox reports `unsupported`, naming graphicx", () => {
  const result = compileSource(doc("\\rotatebox{90}{x}"));
  const hit = unsupportedFor(result, "\\rotatebox");
  assert.ok(hit !== undefined, `did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(hit.severity, "error");
  assert.match(hit.message, /graphicx/);
});

test("\\usepackage{biblatex} reports `unsupported`, naming biblatex", () => {
  const result = compileSource(
    "\\documentclass{article}\n\\usepackage{biblatex}\n\\begin{document}\nx\n\\end{document}\n",
  );
  const hit = unsupportedFor(result, "\\usepackage{biblatex}");
  assert.ok(hit !== undefined, `did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(hit.severity, "error");
});
