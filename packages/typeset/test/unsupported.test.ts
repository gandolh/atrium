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

const UNSUPPORTED_COMMANDS = [
  "centering",
  "cite",
  "citep",
  "citet",
  "nocite",
  "bibliography",
  "bibitem",
  "textsc",
  "scshape",
  "textsl",
  "slshape",
  "marginpar",
  "footnotemark",
  "footnotetext",
  "thanks",
  "and",
  "hspace",
  "vspace",
  "hfill",
  "vfill",
  "smallskip",
  "medskip",
  "bigskip",
  "linebreak",
  "nolinebreak",
  "pagestyle",
  "thispagestyle",
  "setlength",
  "addtolength",
  "newcounter",
  "setcounter",
  "addtocounter",
  "stepcounter",
  "refstepcounter",
  "appendix",
  "chapter",
  "part",
  "index",
  "glossary",
  "newtheorem",
  "usetikzlibrary",
  "colorbox",
  "textcolor",
  "href",
  "url",
];

test("every unsupported command in the brief's inventory reports `unsupported` naming itself", () => {
  for (const name of UNSUPPORTED_COMMANDS) {
    const result = compileSource(doc(`\\${name}`));
    const hit = unsupportedFor(result, `\\${name}`);
    assert.ok(hit !== undefined, `\\${name} did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
    assert.equal(hit.severity, "error", `\\${name} should be error-severity`);
    assert.equal(hit.line, 3, `\\${name} should point at the line it was written on`);
  }
});

const TEX_PROGRAMMING_COMMANDS = [
  "def",
  "gdef",
  "edef",
  "xdef",
  "let",
  "catcode",
  "expandafter",
  "noexpand",
  "csname",
  "endcsname",
  "newif",
  "ifx",
  "ifnum",
  "fi",
  "else",
  "advance",
  "multiply",
  "divide",
  "count",
  "dimen",
  "newcount",
  "newdimen",
  "hbox",
  "vbox",
  "makeatletter",
  "makeatother",
  "write",
  "immediate",
  "openout",
  "special",
];

test("every TeX-programming primitive reports `unsupported`, permanently out of scope", () => {
  for (const name of TEX_PROGRAMMING_COMMANDS) {
    const result = compileSource(doc(`\\${name}`));
    const hit = unsupportedFor(result, `\\${name}`);
    assert.ok(hit !== undefined, `\\${name} did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
    assert.match(hit.message, /permanently out of scope/);
  }
});

const UNSUPPORTED_ENVIRONMENTS = [
  "wrapfigure",
  "tabularx",
  "longtable",
  "array",
  "eqnarray",
  "thebibliography",
  "center",
  "flushleft",
  "flushright",
  "quote",
  "quotation",
  "verse",
  "minipage",
  "tikzpicture",
  "lstlisting",
  "Verbatim",
  "multicols",
  "titlepage",
  "list",
  "trivlist",
  "picture",
  "theorem",
  "proof",
];

test("every unsupported environment in the brief's inventory reports `unsupported` naming itself", () => {
  for (const name of UNSUPPORTED_ENVIRONMENTS) {
    const result = compileSource(doc(`\\begin{${name}}\nx\n\\end{${name}}`));
    const hit = unsupportedFor(result, name);
    assert.ok(hit !== undefined, `${name} did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
    assert.equal(hit.severity, "error");
  }
});

const IMPLEMENTED_MATH_ENVIRONMENTS = ["equation", "equation*", "align", "align*", "gather", "displaymath"];

test("the implemented mathenvs are found by name, not reported as undefined", () => {
  for (const name of IMPLEMENTED_MATH_ENVIRONMENTS) {
    const result = compileSource(doc(`\\begin{${name}}\nx=y\n\\end{${name}}`));
    assert.ok(
      !result.diagnostics.some((d) => d.code === "undefined-environment"),
      `${name} reported undefined-environment — got: ${JSON.stringify(result.diagnostics)}`,
    );
    for (const d of result.diagnostics) {
      assert.equal(
        typeof (d.construct ?? ""),
        "string",
        `${name}: construct must be a string, got ${JSON.stringify(d.construct)}`,
      );
    }
  }
});

test("the `math` mathenv, which the math scope declined, reports `unsupported` and not `undefined-environment`", () => {
  const result = compileSource(doc("\\begin{math}\nx=y\n\\end{math}"));
  const hit = unsupportedFor(result, "math");
  assert.ok(hit !== undefined, `math did not report unsupported — got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(typeof hit.construct, "string");
});

function mathSiteRefusals(result: CompileResult): Diagnostic[] {
  return result.diagnostics.filter(
    (d) => d.code === "unsupported" || d.code === "undefined-command" || d.code === "undefined-environment",
  );
}

test("inline math ($...$) is implemented — nothing refuses the site itself", () => {
  const result = compileSource(doc("Some $x+y$ math."));
  assert.deepEqual(mathSiteRefusals(result), []);
  assert.deepEqual(
    result.diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.construct]),
    [["missing-font", "$...$"]],
  );
  assert.equal(result.pdf, null);
});

test("display math (\\[...\\]) is implemented — nothing refuses the site itself", () => {
  const result = compileSource(doc("\\[x+y\\]"));
  assert.deepEqual(mathSiteRefusals(result), []);
  assert.deepEqual(
    result.diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.construct]),
    [["missing-font", "\\[...\\]"]],
  );
  assert.equal(result.pdf, null);
});

test("a declined construct inside a math site reports `unsupported` naming itself", () => {
  const inline = compileSource(doc("Some $\\operatorname{foo}(x)$ math."));
  assert.ok(unsupportedFor(inline, "\\operatorname") !== undefined);
  const display = compileSource(doc("\\[\\begin{cases}1\\end{cases}\\]"));
  assert.ok(unsupportedFor(display, "cases") !== undefined);
});

test("\\documentclass for a class other than article reports `unsupported`", () => {
  const result = compileSource("\\documentclass{report}\n\\begin{document}\nx\n\\end{document}\n");
  const hit = unsupportedFor(result, "\\documentclass{report}");
  assert.ok(hit !== undefined);
});

test("\\usepackage outside the accepted five reports `unsupported`", () => {
  const result = compileSource("\\documentclass{article}\n\\usepackage{tikz}\n\\begin{document}\nx\n\\end{document}\n");
  assert.ok(unsupportedFor(result, "\\usepackage{tikz}") !== undefined);
});

test("\\usepackage for one of the five accepted packages is an info, not an error, and has no effect", () => {
  for (const name of ["geometry", "inputenc", "fontenc", "lmodern", "textcomp"]) {
    const result = compileSource(
      `\\documentclass{article}\n\\usepackage{${name}}\n\\begin{document}\nx\n\\end{document}\n`,
    );
    assert.ok(
      !result.diagnostics.some(
        (d) => d.code === "unsupported" && d.severity === "error" && d.construct === `\\usepackage{${name}}`,
      ),
    );
    assert.ok(result.pdf !== null, `\\usepackage{${name}} should not block compilation`);
  }
  for (const name of ["inputenc", "fontenc", "lmodern", "textcomp"]) {
    const result = compileSource(
      `\\documentclass{article}\n\\usepackage{${name}}\n\\begin{document}\nx\n\\end{document}\n`,
    );
    const info = result.diagnostics.find((d) => d.construct === `\\usepackage{${name}}`);
    assert.ok(info !== undefined, `\\usepackage{${name}} should still produce an info diagnostic`);
    assert.equal(info.severity, "info");
    assert.match(info.message, /has no effect/);
  }
});

test("\\section[short]{...} reports `unsupported` for the optional short-title form", () => {
  const result = compileSource(doc("\\section[Short]{Long Title}"));
  assert.ok(unsupportedFor(result, "\\section[...]") !== undefined);
});

test("\\\\[len] reports `unsupported` for the extra-space form of a line break", () => {
  const result = compileSource(doc("Line one\\\\[2em]\nLine two"));
  assert.ok(unsupportedFor(result, "\\\\[...]") !== undefined);
});

test("itemize[...] options report `unsupported`", () => {
  const result = compileSource(doc("\\begin{itemize}[label=x]\n\\item one\n\\end{itemize}"));
  assert.ok(unsupportedFor(result, "itemize[...]") !== undefined);
});

test("\\item[...] on an enumerate reports `unsupported`", () => {
  const result = compileSource(doc("\\begin{enumerate}\n\\item[a] one\n\\end{enumerate}"));
  assert.ok(unsupportedFor(result, "\\item[...]") !== undefined);
});

test("\\renewcommand of a formatting hook (\\thesection) reports `unsupported`", () => {
  const result = compileSource(
    "\\documentclass{article}\n\\renewcommand{\\thesection}{X}\n\\begin{document}\nx\n\\end{document}\n",
  );
  assert.ok(unsupportedFor(result, "\\thesection") !== undefined);
});

test("\\renewcommand of a formatting hook (\\labelenumii) reports `unsupported`", () => {
  const result = compileSource(
    "\\documentclass{article}\n\\renewcommand{\\labelenumii}{Y}\n\\begin{document}\nx\n\\end{document}\n",
  );
  assert.ok(unsupportedFor(result, "\\labelenumii") !== undefined);
});

test("\\input inside a macro definition is diagnosed, not silently dropped", () => {
  const src =
    "\\documentclass{article}\n\\newcommand{\\startinput}{\\input}\n\\begin{document}\n\\startinput{other}\n\\end{document}\n";
  const result = compileSource(src);
  const hit = result.diagnostics.find((d) => d.construct === "\\input");
  assert.ok(hit !== undefined, `\\input was dropped without a diagnostic, got: ${JSON.stringify(result.diagnostics)}`);
  assert.equal(hit.severity, "error");
  assert.equal(hit.code, "syntax");
  assert.equal(hit.line, 2);
  assert.equal(result.pdf, null);
});

test("\\today is a warning, not an error, and does not block compilation", () => {
  const result = compileSource(doc("Today is \\today."));
  const hit = result.diagnostics.find((d) => d.construct === "\\today");
  assert.ok(hit !== undefined);
  assert.equal(hit.severity, "warning");
  assert.equal(hit.code, "unsupported");
  assert.ok(result.pdf !== null, "\\today should not block compilation");
});

test("\\maketitle with no \\date is a warning, not an error", () => {
  const result = compileSource(
    "\\documentclass{article}\n\\title{T}\n\\begin{document}\n\\maketitle\n\\end{document}\n",
  );
  const hit = result.diagnostics.find((d) => d.construct === "\\maketitle" && d.code === "unsupported");
  assert.ok(hit !== undefined);
  assert.equal(hit.severity, "warning");
  assert.ok(result.pdf !== null);
});

test("a genuine LaTeX command reports `unsupported`; an invented one reports `undefined-command`", () => {
  const real = compileSource(doc("\\textsc{x}"));
  assert.equal(real.diagnostics.find((d) => d.construct === "\\textsc")?.code, "unsupported");

  const fake = compileSource(doc("\\notarealcommand"));
  const fakeDiag = fake.diagnostics.find((d) => d.construct === "\\notarealcommand");
  assert.ok(fakeDiag !== undefined);
  assert.equal(fakeDiag.code, "undefined-command");
  assert.doesNotMatch(fakeDiag.message, /this engine does not implement/);
});

test("a genuine LaTeX environment reports `unsupported`; an invented one reports `undefined-environment`", () => {
  const real = compileSource(doc("\\begin{longtable}{c}\nx\n\\end{longtable}"));
  assert.equal(real.diagnostics.find((d) => d.construct === "longtable")?.code, "unsupported");

  const fake = compileSource(doc("\\begin{notarealenv}\nx\n\\end{notarealenv}"));
  const fakeDiag = fake.diagnostics.find((d) => d.construct === "notarealenv");
  assert.ok(fakeDiag !== undefined);
  assert.equal(fakeDiag.code, "undefined-environment");
});

test("an unsupported construct several lines into a document reports the right line", () => {
  const src = [
    "\\documentclass{article}",
    "\\begin{document}",
    "Line three text.",
    "Line four text.",
    "\\textsc{cat}",
    "\\end{document}",
    "",
  ].join("\n");
  const result = compileSource(src);
  const hit = unsupportedFor(result, "\\textsc");
  assert.ok(hit !== undefined);
  assert.equal(hit.line, 5);
});

test("an unsupported construct inside a \\newcommand body reports the definition's line, not the call site's", () => {
  const src = [
    "\\documentclass{article}",
    "\\newcommand{\\foo}{\\textsc{x}}",
    "\\begin{document}",
    "Some text here.",
    "More text.",
    "\\foo",
    "\\end{document}",
    "",
  ].join("\n");
  const result = compileSource(src);
  const hit = unsupportedFor(result, "\\textsc");
  assert.ok(hit !== undefined);
  assert.equal(hit.line, 2, "the diagnostic should point at the source line the construct is literally written on");
});

test("a document made entirely of unsupported constructs reports every one of them, not just the first", () => {
  const src = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\includegraphics{a.png}",
    "\\centering",
    "\\thanks{x}",
    "\\href{http://x}{y}",
    "\\end{document}",
    "",
  ].join("\n");
  const result = compileSource(src);
  const unsupportedConstructs = result.diagnostics.filter((d) => d.code === "unsupported").map((d) => d.construct);
  assert.deepEqual(new Set(unsupportedConstructs), new Set(["\\centering", "\\thanks", "\\href"]));
  assert.equal(result.diagnostics.find((d) => d.construct === "\\includegraphics")?.line, 3);
  assert.equal(result.diagnostics.find((d) => d.construct === "\\centering")?.line, 4);
  assert.equal(result.diagnostics.find((d) => d.construct === "\\thanks")?.line, 5);
  assert.equal(result.diagnostics.find((d) => d.construct === "\\href")?.line, 6);
});
