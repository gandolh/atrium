import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLatex } from "../src/parse/index.ts";

test("an unclosed environment produces a syntax diagnostic naming it, at the \\begin line", () => {
  const { root, diagnostics } = parseLatex("intro\n\\begin{itemize}\n\\item one\n", "x.tex");
  assert.equal(diagnostics.length, 1);
  const d = diagnostics[0]!;
  assert.equal(d.severity, "error");
  assert.equal(d.code, "syntax");
  assert.equal(d.file, "x.tex");
  assert.equal(d.line, 2);
  assert.match(d.message, /unclosed environment `itemize`/);
  assert.equal(d.construct, "\\begin{itemize}");
  assert.ok(root.some((n) => n.type === "command" && n.name === "begin"));
});

test("a mismatched \\end produces its own diagnostic naming the environment it claims to close", () => {
  const { diagnostics } = parseLatex("\\begin{itemize}\n\\item one\n\\end{enumerate}\n", "x.tex");
  assert.equal(diagnostics.length, 2);
  const [openDiag, closeDiag] = diagnostics;
  assert.match(openDiag!.message, /unclosed environment `itemize`/);
  assert.equal(closeDiag!.code, "syntax");
  assert.equal(closeDiag!.line, 3);
  assert.match(closeDiag!.message, /\\end\{enumerate\} has no matching \\begin\{enumerate\}/);
});

test("a stray \\end with no \\begin at all is its own diagnostic", () => {
  const { diagnostics } = parseLatex("text \\end{itemize} more", "x.tex");
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]!.code, "syntax");
  assert.match(diagnostics[0]!.message, /\\end\{itemize\} has no matching \\begin/);
});

test("an unclosed group produces a syntax diagnostic at the opening brace", () => {
  const { root, diagnostics } = parseLatex("a {grouped text b", "x.tex");
  assert.equal(diagnostics.length, 1);
  const d = diagnostics[0]!;
  assert.equal(d.severity, "error");
  assert.equal(d.code, "syntax");
  assert.equal(d.line, 1);
  assert.match(d.message, /unmatched \{/);
  assert.equal(d.construct, "{");
  assert.ok(root.some((n) => n.type === "text" && n.value === "{"));
});

test("a stray closing brace produces a syntax diagnostic at its own position", () => {
  const { diagnostics } = parseLatex("a } b", "x.tex");
  assert.equal(diagnostics.length, 1);
  const d = diagnostics[0]!;
  assert.equal(d.code, "syntax");
  assert.equal(d.line, 1);
  assert.equal(d.column, 3);
  assert.match(d.message, /unmatched \}/);
  assert.equal(d.construct, "}");
});

test("a required argument left unclosed to end of input still reports the { it fell back to, not a crash", () => {
  const { diagnostics } = parseLatex("\\section{Unclosed title\nmore text", "x.tex");
  assert.ok(diagnostics.some((d) => d.code === "syntax" && /unmatched \{/.test(d.message)));
});

test("a document with no malformed constructs produces no syntax diagnostics", () => {
  const { diagnostics } = parseLatex("\\section{Fine}\n\nSome text with \\textbf{bold}.\n", "x.tex");
  assert.deepEqual(diagnostics, []);
});

test("parseLatex never throws, across a battery of malformed inputs", () => {
  const inputs = [
    "",
    "{",
    "}",
    "{{{{{",
    "}}}}}",
    "\\begin{a}\\begin{b}\\begin{c}",
    "\\end{a}\\end{b}\\end{c}",
    "\\section{",
    "\\newcommand{\\x}[",
    "$x",
    "\\begin{itemize}\\end{enumerate}\\end{itemize}",
    "%",
    "\\",
  ];
  for (const input of inputs) {
    assert.doesNotThrow(() => parseLatex(input, "x.tex"), `input ${JSON.stringify(input)} should not throw`);
  }
});
