import { test } from "node:test";
import assert from "node:assert/strict";
import type { CompileResult } from "../src/index.ts";
import { buildDocument, compile, createLatinModernProvider } from "../src/index.ts";
import { loadLatinModernBytes } from "../node/fonts.ts";
import { loadFixture } from "./harness.ts";

const fonts = createLatinModernProvider(loadLatinModernBytes());
const encoder = new TextEncoder();

function encode(text: string): Uint8Array {
  return encoder.encode(text);
}

function project(body: string): { files: Record<string, Uint8Array>; entrypoint: string } {
  return {
    files: { "main.tex": encode(`\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`) },
    entrypoint: "main.tex",
  };
}

function budgetDiagnostics(result: CompileResult) {
  return result.diagnostics.filter((d) => d.code === "budget-exceeded");
}

function smallDocument(): { files: Record<string, Uint8Array>; entrypoint: string } {
  const paras = Array.from(
    { length: 5 },
    (_, i) => `Paragraph number ${i} with some words in it to spend steps and steps and steps.`,
  ).join("\n\n");
  return project(paras);
}

test("a low step budget stops the compile with exactly one diagnostic and steps === stepBudget", () => {
  const fixture = loadFixture("prose");
  const result = compile(fixture.files, fixture.entrypoint, { fonts, stepBudget: 50 });
  assert.equal(result.pdf, null);
  const diags = budgetDiagnostics(result);
  assert.equal(
    diags.length,
    1,
    `expected exactly one budget-exceeded diagnostic, got ${diags.length}: ${JSON.stringify(diags)}`,
  );
  assert.equal(result.stats.steps, 50);
});

test("a step budget large enough for the document produces no budget diagnostic", () => {
  const fixture = loadFixture("prose");
  const result = compile(fixture.files, fixture.entrypoint, { fonts, stepBudget: 5_000_000 });
  assert.equal(budgetDiagnostics(result).length, 0);
  assert.ok(result.pdf !== null);
});

test("no double-report when the document-building stage is the one that runs out", () => {
  const { files, entrypoint } = smallDocument();
  for (let budget = 10; budget <= 800; budget += 5) {
    const result = compile(files, entrypoint, { fonts, stepBudget: budget });
    const diags = budgetDiagnostics(result);
    assert.ok(
      diags.length <= 1,
      `stepBudget=${budget}: expected at most one budget-exceeded diagnostic, got ` +
        `${diags.length}: ${JSON.stringify(diags.map((d) => d.message))}`,
    );
  }
});

test("a self-referential macro (\\x -> \\x) terminates with a diagnostic, never a hang", () => {
  const src = "\\documentclass{article}\n\\newcommand{\\x}{\\x}\n\\begin{document}\n\\x\n\\end{document}\n";
  const t0 = performance.now();
  const result = compile({ "main.tex": encode(src) }, "main.tex", { fonts });
  const elapsed = performance.now() - t0;
  assert.equal(result.pdf, null);
  assert.equal(budgetDiagnostics(result).length, 1);
  assert.match(result.diagnostics[0]!.message, /never terminates/);
  assert.ok(elapsed < 2000, `expected the recursion to be caught quickly, took ${elapsed.toFixed(1)}ms`);
});

test("a doubling macro (\\l -> \\l\\l) terminates well under a second — pins the 17s splice regression", () => {
  const src = "\\documentclass{article}\n\\newcommand{\\l}{\\l\\l}\n\\begin{document}\n\\l\n\\end{document}\n";
  const t0 = performance.now();
  const result = compile({ "main.tex": encode(src) }, "main.tex", { fonts });
  const elapsed = performance.now() - t0;
  assert.equal(result.pdf, null);
  assert.equal(budgetDiagnostics(result).length, 1);
  assert.ok(elapsed < 1000, `doubling macro took ${elapsed.toFixed(1)}ms — expected well under 1000ms`);
});

test("a doubling macro is stopped by the pending-node cap before the step budget is even reached", () => {
  const src = "\\documentclass{article}\n\\newcommand{\\l}{\\l\\l}\n\\begin{document}\n\\l\n\\end{document}\n";
  const result = compile({ "main.tex": encode(src) }, "main.tex", { fonts });
  assert.ok(
    result.stats.steps < 5_000_000,
    `expected to stop well short of the step budget, got ${result.stats.steps}`,
  );
  assert.match(result.diagnostics[0]!.message, /unread nodes/);
});

test("maxPages stops a runaway document with one diagnostic and no unbounded work", () => {
  const body = Array.from({ length: 500 }, (_, i) => `Text ${i}.\n\n\\newpage`).join("\n\n");
  const { files, entrypoint } = project(body);
  const t0 = performance.now();
  const result = compile(files, entrypoint, { fonts, maxPages: 3 });
  const elapsed = performance.now() - t0;
  assert.equal(result.pages.length, 3);
  assert.equal(result.pdf, null);
  const limitDiags = result.diagnostics.filter((d) => d.code === "limit-exceeded");
  assert.equal(limitDiags.length, 1);
  assert.ok(elapsed < 10_000, `maxPages enforcement took ${elapsed.toFixed(1)}ms`);
});

test("a maxPages large enough for the document produces no limit diagnostic", () => {
  const { files, entrypoint } = project("Text.\n\n\\newpage\n\nMore text.");
  const result = compile(files, entrypoint, { fonts, maxPages: 2000 });
  assert.ok(!result.diagnostics.some((d) => d.code === "limit-exceeded"));
  assert.ok(result.pdf !== null);
});

test("maxOutputBytes rejects with no bytes and reports the size it computed", () => {
  const fixture = loadFixture("prose");
  const result = compile(fixture.files, fixture.entrypoint, { fonts, maxOutputBytes: 10 });
  assert.equal(result.pdf, null);
  assert.equal(result.stats.bytes, 0);
  const limitDiags = result.diagnostics.filter((d) => d.code === "limit-exceeded");
  assert.equal(limitDiags.length, 1);
  assert.match(limitDiags[0]!.message, /would be \d+ bytes/);
});

test("maxOutputBytes exactly at the PDF's real size does not reject it", () => {
  const fixture = loadFixture("prose");
  const uncapped = compile(fixture.files, fixture.entrypoint, { fonts });
  assert.ok(uncapped.pdf !== null);
  const exact = compile(fixture.files, fixture.entrypoint, { fonts, maxOutputBytes: uncapped.pdf.length });
  assert.ok(exact.pdf !== null);
  assert.deepEqual([...exact.pdf], [...uncapped.pdf]);
});

test("maxOutputBytes rejection completes quickly rather than allocating first", () => {
  const fixture = loadFixture("structured");
  const t0 = performance.now();
  const result = compile(fixture.files, fixture.entrypoint, { fonts, maxOutputBytes: 1 });
  const elapsed = performance.now() - t0;
  assert.equal(result.pdf, null);
  assert.ok(elapsed < 5000, `maxOutputBytes rejection took ${elapsed.toFixed(1)}ms`);
});

test("an already-aborted signal produces exactly one cancellation diagnostic", () => {
  const fixture = loadFixture("prose");
  const result = compile(fixture.files, fixture.entrypoint, { fonts, signal: { aborted: true } });
  assert.equal(result.pdf, null);
  const diags = budgetDiagnostics(result);
  assert.equal(diags.length, 1, `expected exactly one, got: ${JSON.stringify(diags)}`);
  assert.match(diags[0]!.message, /cancelled/);
  assert.equal(result.stats.steps, 0);
});

test("a signal is polled repeatedly at step boundaries, not read once at the start", () => {
  let reads = 0;
  const signal = {
    get aborted() {
      reads++;
      return reads > 20;
    },
  };
  const fixture = loadFixture("structured");
  const result = compile(fixture.files, fixture.entrypoint, { fonts, signal });
  assert.equal(result.pdf, null);
  assert.ok(reads > 20, "the signal must be polled repeatedly, not read once");
  assert.ok(budgetDiagnostics(result).some((d) => /cancelled/.test(d.message)));
});

test("no double-report when cancellation lands while the document-building stage is flushing blocks", () => {
  const { files, entrypoint } = smallDocument();
  for (let threshold = 10; threshold <= 800; threshold += 5) {
    let reads = 0;
    const signal = {
      get aborted() {
        reads++;
        return reads > threshold;
      },
    };
    const result = compile(files, entrypoint, { fonts, signal });
    const diags = budgetDiagnostics(result);
    assert.ok(
      diags.length <= 1,
      `threshold=${threshold}: expected at most one budget-exceeded diagnostic, got ` +
        `${diags.length}: ${JSON.stringify(diags.map((d) => d.message))}`,
    );
  }
});

test("repeated in-process compiles of the same source are byte-identical", () => {
  const fixture = loadFixture("structured");
  const first = compile(fixture.files, fixture.entrypoint, { fonts }).pdf;
  assert.ok(first !== null);
  for (let i = 0; i < 5; i++) {
    const next = compile(fixture.files, fixture.entrypoint, { fonts }).pdf;
    assert.ok(next !== null);
    assert.deepEqual([...next], [...first]);
  }
});

function selfIncludingDocument(): { files: Record<string, Uint8Array>; buildCost: number; fullCost: number } {
  const filler = Array.from({ length: 60 }, (_, i) => `Filler paragraph ${i} with enough words here.`).join("\n\n");
  const src = `\\documentclass{article}\\begin{document}\\input{main}\n${filler}\n\\end{document}`;
  const files = { "main.tex": new TextEncoder().encode(src) };
  const full = compile(files, "main.tex", { fonts });
  const build = buildDocument({ "main.tex": src }, "main.tex");
  return { files, buildCost: build.steps, fullCost: full.stats.steps };
}

test("a non-budget error does not suppress a genuine layout-budget diagnostic", () => {
  const { files, buildCost, fullCost } = selfIncludingDocument();
  assert.ok(buildCost < fullCost, "fixture must cost more to lay out than to build");

  for (let budget = buildCost + 50; budget < fullCost; budget += 100) {
    const result = compile(files, "main.tex", { fonts, stepBudget: budget });
    const codes = result.diagnostics.map((d) => d.code);
    assert.ok(codes.includes("syntax"), `budget ${budget}: the self-include should still be reported, got [${codes}]`);
    assert.equal(
      codes.filter((c) => c === "budget-exceeded").length,
      1,
      `budget ${budget}: expected exactly one budget-exceeded alongside it, got [${codes}]`,
    );
  }
});

test("a stopped budget does not invent undefined-reference errors", () => {
  const filler = Array.from({ length: 60 }, (_, i) => `Filler paragraph ${i} with enough words to take up room.`).join(
    "\n\n",
  );
  const src =
    `\\documentclass{article}\\begin{document}\\section{A}\\label{a}\n${filler}\n` +
    `\\section{B}\\label{b}\n${filler}\nSee \\pageref{a} and \\pageref{b}.\\end{document}`;
  const files = { "main.tex": new TextEncoder().encode(src) };

  for (let budget = 2000; budget <= 40000; budget += 2000) {
    const result = compile(files, "main.tex", { fonts, stepBudget: budget });
    assert.equal(
      result.diagnostics.filter((d) => d.code === "undefined-reference").length,
      0,
      `budget ${budget}: invented undefined-reference, got ${JSON.stringify(result.diagnostics)}`,
    );
  }
  assert.equal(compile(files, "main.tex", { fonts }).diagnostics.length, 0);
});

test("compile() does not throw when the options object is null rather than absent", () => {
  // TypeScript's `opts = {}` default only fires on `undefined`. A JS caller, or
  // a deserialised job payload whose options field came back null, reached
  // `resolveCompileOptions` above the try and escaped the never-throws contract.
  const files = { "main.tex": new TextEncoder().encode("\\documentclass{article}\\begin{document}x\\end{document}") };
  const result = compile(files, "main.tex", null as unknown as undefined);
  assert.equal(result.pdf, null);
  assert.ok(result.diagnostics.some((d) => d.code === "internal"));
});
