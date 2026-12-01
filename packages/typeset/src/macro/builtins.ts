import type { DisplayMathVariant, FloatClass, FontSelection, HeadingLevel, ListVariant } from "../doc/model.ts";

/**
 * The builtin command and environment tables.
 *
 * This file is **data, not behaviour**: every command the engine knows about
 * appears here exactly once, with a `role` that says which branch of the
 * document builder handles it. Keeping it declarative is what makes the
 * loud-failure contract (D38) checkable — a name that is in no table at all is
 * an `undefined-command`, a name whose role is `unsupported` is real LaTeX we
 * chose not to implement, and there is no third case where a command quietly
 * does nothing.
 *
 * **Adding a command (chunk 8 and later):** add one row to `BUILTIN_COMMANDS`.
 * If it fits an existing role — a style, a fixed symbol, a sectioning level —
 * nothing else changes. If it needs its own branch, give it
 * `{ role: "special", id: "..." }`, widen `SpecialId`, and add the `case` to
 * `applySpecial` in `doc/build.ts`; the compiler will point at the missing case
 * because `SpecialId` is a closed union. Environments work the same way through
 * `BUILTIN_ENVIRONMENTS`.
 */

/** A command with its own branch in the builder. Closed on purpose — see above. */
export type SpecialId =
  | "documentclass"
  | "usepackage"
  | "title"
  | "author"
  | "date"
  | "maketitle"
  | "tableofcontents"
  | "listoffigures"
  | "listoftables"
  | "caption"
  | "includegraphics"
  | "cite"
  | "citep"
  | "citet"
  | "nocite"
  | "bibliography"
  | "bibliographystyle"
  | "label"
  | "ref"
  | "pageref"
  | "footnote"
  | "item"
  | "linebreak"
  | "pagebreak"
  | "noindent"
  | "today"
  | "verb"
  | "stray-environment"
  | "ignore";

export type BuiltinSpec =
  | { role: "text-style"; font?: Partial<FontSelection>; emph?: boolean; underline?: boolean }
  | { role: "style-declaration"; font?: Partial<FontSelection>; emph?: boolean; reset?: boolean }
  | { role: "symbol"; text: string }
  | { role: "section"; level: HeadingLevel }
  | { role: "special"; id: SpecialId }
  | { role: "math-only" }
  | { role: "unsupported"; detail: string };

const TEX_PROGRAMMING =
  "the engine reads LaTeX-shaped documents and does not execute TeX; this is permanently out of scope";

function texProgramming(): BuiltinSpec {
  return { role: "unsupported", detail: TEX_PROGRAMMING };
}

function unimplemented(detail: string): BuiltinSpec {
  return { role: "unsupported", detail };
}

/**
 * The math allowlist, and the reason it exists.
 *
 * D41 §5 is the owner's explicit call: **math is gated to the declared scope**,
 * even where MathJax would happily render more. The recommendation was the
 * opposite — accept MathJax's surface and treat the Out list as "not promised"
 * — and it was overridden deliberately, because a subset engine whose subset is
 * not precisely knowable cannot honour D38's promise that an unimplemented
 * construct *says so*. The cost accepted with it: this list has to be
 * maintained by hand, and it refuses constructs that demonstrably work.
 *
 * The gate has two halves and this file holds the data for both:
 *
 * 1. **Names written outside math mode** reach `BUILTIN_COMMANDS` /
 *    `BUILTIN_ENVIRONMENTS` like any other command, so the In-list names appear
 *    there with `role: "math-only"` — `\frac` is real LaTeX and must never
 *    report `undefined-command`, but outside `$…$` there is nothing for it to
 *    set. Same shape as `\bibitem`'s row, which says the same thing about
 *    `thebibliography`.
 * 2. **Names written inside math mode** never reach those tables at all: the
 *    body of a math run is not walked, it is printed back to TeX and handed to
 *    the renderer. `doc/build.ts` walks it once more for the gate, and reports
 *    every name in `DECLINED_MATH_COMMANDS`/`DECLINED_MATH_ENVIRONMENTS`.
 *
 * That second half is a **name-level** gate on the *expanded* AST, and it is
 * deliberately not the whole gate D41 §5 describes. §5 asks for a gate on
 * MathJax's MathML output, because MathJax expands macros of its own that this
 * engine has never seen (`\implies`, `\to`'s aliases, the whole amsmath macro
 * layer) and the AST therefore cannot show what was really used. That gate
 * needs MathJax and belongs to chunk 40.2; this one catches everything a
 * document writes literally, which is every case an author can be told about by
 * line number, and it needs no renderer to work.
 */

/**
 * Every math command the declared scope promises to set. Chunk 40.2's MathML
 * gate reads this too — one list, so the two halves of the gate cannot drift.
 *
 * Grouped by the In list's own bullets. Names already in `BUILTIN_COMMANDS`
 * with a text-mode meaning (`\underline`, `\ldots`, `\dots`) are **not** here:
 * the explicit rows below win over the generated ones, and a command that means
 * something in both modes is not math-only.
 */
export const MATH_COMMANDS: readonly string[] = [
  "frac",
  "dfrac",
  "tfrac",
  "binom",
  "dbinom",
  "tbinom",
  "sqrt",
  "overbrace",
  "underbrace",
  "overline",
  "overrightarrow",
  "overleftarrow",
  "sum",
  "prod",
  "coprod",
  "int",
  "iint",
  "iiint",
  "oint",
  "bigcup",
  "bigcap",
  "bigoplus",
  "bigotimes",
  "bigvee",
  "bigwedge",
  "bigsqcup",
  "limits",
  "nolimits",
  "displaystyle",
  "textstyle",
  "scriptstyle",
  "scriptscriptstyle",
  "hat",
  "widehat",
  "bar",
  "vec",
  "dot",
  "ddot",
  "tilde",
  "widetilde",
  "check",
  "breve",
  "acute",
  "grave",
  "mathring",
  "left",
  "right",
  "middle",
  "big",
  "Big",
  "bigg",
  "Bigg",
  "bigl",
  "bigr",
  "Bigl",
  "Bigr",
  "biggl",
  "biggr",
  "Biggl",
  "Biggr",
  "bigm",
  "Bigm",
  "biggm",
  "Biggm",
  "langle",
  "rangle",
  "lvert",
  "rvert",
  "lVert",
  "rVert",
  "vert",
  "Vert",
  "lfloor",
  "rfloor",
  "lceil",
  "rceil",
  "backslash",
  "mathbb",
  "mathcal",
  "mathrm",
  "mathbf",
  "mathit",
  "mathsf",
  "mathtt",
  "mathnormal",
  "boldsymbol",
  "text",
  "log",
  "ln",
  "lg",
  "exp",
  "sin",
  "cos",
  "tan",
  "sec",
  "csc",
  "cot",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "coth",
  "det",
  "dim",
  "gcd",
  "hom",
  "ker",
  "deg",
  "arg",
  "max",
  "min",
  "sup",
  "inf",
  "lim",
  "liminf",
  "limsup",
  "Pr",
  "bmod",
  "pmod",
  "mod",
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "varepsilon",
  "zeta",
  "eta",
  "theta",
  "vartheta",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "xi",
  "pi",
  "varpi",
  "rho",
  "varrho",
  "sigma",
  "varsigma",
  "tau",
  "upsilon",
  "phi",
  "varphi",
  "chi",
  "psi",
  "omega",
  "Gamma",
  "Delta",
  "Theta",
  "Lambda",
  "Xi",
  "Pi",
  "Sigma",
  "Upsilon",
  "Phi",
  "Psi",
  "Omega",
  "leq",
  "le",
  "geq",
  "ge",
  "neq",
  "ne",
  "equiv",
  "sim",
  "simeq",
  "approx",
  "cong",
  "propto",
  "ll",
  "gg",
  "subset",
  "supset",
  "subseteq",
  "supseteq",
  "in",
  "ni",
  "notin",
  "perp",
  "parallel",
  "mid",
  "prec",
  "succ",
  "preceq",
  "succeq",
  "asymp",
  "doteq",
  "models",
  "vdash",
  "dashv",
  "leqslant",
  "geqslant",
  "times",
  "div",
  "pm",
  "mp",
  "cdot",
  "cdots",
  "vdots",
  "ddots",
  "ast",
  "star",
  "circ",
  "bullet",
  "oplus",
  "ominus",
  "otimes",
  "oslash",
  "odot",
  "cap",
  "cup",
  "sqcup",
  "sqcap",
  "setminus",
  "wedge",
  "vee",
  "land",
  "lor",
  "neg",
  "lnot",
  "forall",
  "exists",
  "nexists",
  "nabla",
  "partial",
  "infty",
  "emptyset",
  "varnothing",
  "hbar",
  "ell",
  "Re",
  "Im",
  "aleph",
  "angle",
  "triangle",
  "surd",
  "top",
  "bot",
  "prime",
  "colon",
  "to",
  "gets",
  "rightarrow",
  "leftarrow",
  "leftrightarrow",
  "Rightarrow",
  "Leftarrow",
  "Leftrightarrow",
  "longrightarrow",
  "longleftarrow",
  "longleftrightarrow",
  "Longrightarrow",
  "Longleftarrow",
  "Longleftrightarrow",
  "mapsto",
  "longmapsto",
  "hookrightarrow",
  "hookleftarrow",
  "uparrow",
  "downarrow",
  "updownarrow",
  "Uparrow",
  "Downarrow",
  "nearrow",
  "searrow",
  "swarrow",
  "nwarrow",
  "implies",
  "impliedby",
  "iff",
  "quad",
  "qquad",
  "nonumber",
  "notag",
];

/**
 * Every math environment the declared scope promises to set, and which display
 * variant each one is. `null` means it is a *structure* inside a formula
 * (`pmatrix`, `array`) rather than a display of its own, so it has no variant:
 * written inside math it is part of the TeX handed to the renderer, and written
 * outside math it is `math-only` like `\frac` is.
 *
 * `Bmatrix` and `Vmatrix` are here beside the four the scope names: the In list
 * bullet is "Matrices", and these two are the same construct with a different
 * pair of delimiters, set by the same MathJax code path.
 */
export const MATH_ENVIRONMENTS: Readonly<Record<string, DisplayMathVariant | null>> = {
  equation: "equation",
  "equation*": "equation*",
  displaymath: "displaymath",
  align: "align",
  "align*": "align*",
  gather: "gather",
  "gather*": "gather*",
  split: "split",
  matrix: null,
  pmatrix: null,
  bmatrix: null,
  Bmatrix: null,
  vmatrix: null,
  Vmatrix: null,
  array: null,
};

/**
 * Math commands the math work declines, and why. Every one of these is real LaTeX
 * that a real document could contain, so every one is `unsupported` and never
 * `undefined-command` — conflating the two is the bug D38 exists to prevent.
 *
 * Two of them, `\DeclareMathOperator` and (below) the `cases` environment,
 * render perfectly well in MathJax. They are refused anyway. That is D41 §5,
 * and it is the owner's call, not an oversight: see the note at the top of this
 * section for the trade it buys.
 */
export const DECLINED_MATH_COMMANDS: Readonly<Record<string, string>> = {
  DeclareMathOperator:
    "\\DeclareMathOperator defines a new operator, and brief 40 sets a fixed subset of math rather than executing definitions (its Out list; D41 §5 — MathJax renders it, and the engine declines it anyway so the supported subset stays knowable)",
  operatorname:
    "amsmath's \\operatorname is the inline form of \\DeclareMathOperator, on brief 40's Out list; the built-in operators (\\log, \\sin, \\lim and the rest) are implemented",
  DeclareMathAlphabet: "custom math alphabets are on brief 40's Out list",
  SetMathAlphabet: "custom math alphabets are on brief 40's Out list",
  DeclareSymbolFont: "custom math alphabets are on brief 40's Out list",
  DeclareMathSymbol: "custom math alphabets are on brief 40's Out list",
  mathscr: "\\mathscr needs a script face this engine does not ship; custom math alphabets are on brief 40's Out list",
  mathfrak:
    "\\mathfrak needs a fraktur face this engine does not ship; custom math alphabets are on brief 40's Out list",
  DeclarePairedDelimiter: "the mathtools package is on brief 40's Out list",
  coloneqq: "the mathtools package is on brief 40's Out list",
  mathclap: "the mathtools package is on brief 40's Out list",
  mathllap: "the mathtools package is on brief 40's Out list",
  mathrlap: "the mathtools package is on brief 40's Out list",
  shortintertext: "the mathtools package is on brief 40's Out list",
  prescript: "the mathtools package is on brief 40's Out list",
  dv: "the physics package is on brief 40's Out list",
  pdv: "the physics package is on brief 40's Out list",
  bra: "the physics package is on brief 40's Out list",
  ket: "the physics package is on brief 40's Out list",
  braket: "the physics package is on brief 40's Out list",
  ketbra: "the physics package is on brief 40's Out list",
  vb: "the physics package is on brief 40's Out list",
  va: "the physics package is on brief 40's Out list",
  vu: "the physics package is on brief 40's Out list",
  qty: "the physics and siunitx packages are both on brief 40's Out list, and both define \\qty",
  si: "the siunitx package is on brief 40's Out list",
  SI: "the siunitx package is on brief 40's Out list",
  num: "the siunitx package is on brief 40's Out list",
  ang: "the siunitx package is on brief 40's Out list",
  unit: "the siunitx package is on brief 40's Out list",
  qtylist: "the siunitx package is on brief 40's Out list",
  SIlist: "the siunitx package is on brief 40's Out list",
  tikz: "TikZ in math is on brief 40's Out list; TikZ/pgf is out of scope everywhere",
  xymatrix: "commutative diagrams are on brief 40's Out list",
  tag: "manual equation tags (\\tag) are outside brief 40's In list; an equation's number comes from the equation counter",
  eqref:
    "amsmath's \\eqref is outside brief 40's In list; \\ref to an equation prints its number without the parentheses",
  intertext: "amsmath's \\intertext is outside brief 40's In list",
  substack: "amsmath's \\substack is outside brief 40's In list",
  numberwithin:
    "amsmath's \\numberwithin is outside brief 40's In list; equations are numbered straight through the document, as article.cls numbers them",
};

/** Math environments the math work declines, and why. Same contract as the commands above. */
export const DECLINED_MATH_ENVIRONMENTS: Readonly<Record<string, string>> = {
  cases:
    "brief 40's Out list names cases: an array inside \\left\\{ … \\right. sets the same thing (D41 §5 — MathJax renders cases, and the engine declines it anyway so the supported subset stays knowable)",
  dcases: "the mathtools package is on brief 40's Out list, and cases is on it too",
  rcases: "the mathtools package is on brief 40's Out list, and cases is on it too",
  aligned: "brief 40's In list covers align, align*, gather and split; the aligned box environment is not on it",
  alignedat: "brief 40's In list covers align, align*, gather and split; alignedat is not on it",
  alignat: "brief 40's In list covers align, align*, gather and split; alignat is not on it",
  "alignat*": "brief 40's In list covers align, align*, gather and split; alignat* is not on it",
  flalign: "brief 40's In list covers align, align*, gather and split; flalign is not on it",
  "flalign*": "brief 40's In list covers align, align*, gather and split; flalign* is not on it",
  multline: "brief 40's In list covers align, align*, gather and split; multline is not on it",
  "multline*": "brief 40's In list covers align, align*, gather and split; multline* is not on it",
  gathered: "brief 40's In list covers align, align*, gather and split; the gathered box environment is not on it",
  subequations: "amsmath's subequations renumbers a group of equations, and brief 40 numbers them straight through",
  smallmatrix: "brief 40's In list covers matrix, pmatrix, bmatrix, vmatrix and array; smallmatrix is not on it",
  tikzcd: "commutative diagrams are on brief 40's Out list; TikZ/pgf is out of scope everywhere",
  CD: "commutative diagrams are on brief 40's Out list",
  xy: "commutative diagrams are on brief 40's Out list",
};

function mathOnlyCommandRows(): Record<string, BuiltinSpec> {
  const rows: Record<string, BuiltinSpec> = {};
  for (const name of MATH_COMMANDS) rows[name] = { role: "math-only" };
  return rows;
}

function declinedMathCommandRows(): Record<string, BuiltinSpec> {
  const rows: Record<string, BuiltinSpec> = {};
  for (const [name, detail] of Object.entries(DECLINED_MATH_COMMANDS)) {
    rows[name] = { role: "unsupported", detail };
  }
  return rows;
}

/** Every command name (without its backslash) the engine has heard of. */
export const BUILTIN_COMMANDS: Readonly<Record<string, BuiltinSpec>> = {
  ...mathOnlyCommandRows(),
  ...declinedMathCommandRows(),

  documentclass: { role: "special", id: "documentclass" },
  usepackage: { role: "special", id: "usepackage" },
  RequirePackage: { role: "special", id: "usepackage" },
  title: { role: "special", id: "title" },
  author: { role: "special", id: "author" },
  date: { role: "special", id: "date" },

  begin: { role: "special", id: "stray-environment" },
  end: { role: "special", id: "stray-environment" },

  section: { role: "section", level: "section" },
  subsection: { role: "section", level: "subsection" },
  subsubsection: { role: "section", level: "subsubsection" },
  paragraph: { role: "section", level: "paragraph" },
  maketitle: { role: "special", id: "maketitle" },
  tableofcontents: { role: "special", id: "tableofcontents" },
  item: { role: "special", id: "item" },

  caption: { role: "special", id: "caption" },
  listoffigures: { role: "special", id: "listoffigures" },
  listoftables: { role: "special", id: "listoftables" },
  includegraphics: { role: "special", id: "includegraphics" },

  cite: { role: "special", id: "cite" },
  citep: { role: "special", id: "citep" },
  citet: { role: "special", id: "citet" },
  nocite: { role: "special", id: "nocite" },
  bibliography: { role: "special", id: "bibliography" },
  bibliographystyle: { role: "special", id: "bibliographystyle" },

  label: { role: "special", id: "label" },
  ref: { role: "special", id: "ref" },
  pageref: { role: "special", id: "pageref" },
  footnote: { role: "special", id: "footnote" },

  emph: { role: "text-style", emph: true },
  textbf: { role: "text-style", font: { weight: "bold" } },
  textit: { role: "text-style", font: { slant: "italic" } },
  texttt: { role: "text-style", font: { family: "mono" } },
  textrm: { role: "text-style", font: { family: "serif" } },
  textsf: { role: "text-style", font: { family: "sans" } },
  textmd: { role: "text-style", font: { weight: "regular" } },
  textup: { role: "text-style", font: { slant: "upright" } },
  textnormal: { role: "text-style", font: { family: "serif", weight: "regular", slant: "upright" } },
  underline: { role: "text-style", underline: true },

  bfseries: { role: "style-declaration", font: { weight: "bold" } },
  mdseries: { role: "style-declaration", font: { weight: "regular" } },
  itshape: { role: "style-declaration", font: { slant: "italic" } },
  upshape: { role: "style-declaration", font: { slant: "upright" } },
  ttfamily: { role: "style-declaration", font: { family: "mono" } },
  rmfamily: { role: "style-declaration", font: { family: "serif" } },
  sffamily: { role: "style-declaration", font: { family: "sans" } },
  em: { role: "style-declaration", emph: true },
  normalfont: { role: "style-declaration", reset: true },

  ldots: { role: "symbol", text: "…" },
  dots: { role: "symbol", text: "…" },
  textellipsis: { role: "symbol", text: "…" },
  S: { role: "symbol", text: "§" },
  P: { role: "symbol", text: "¶" },
  dag: { role: "symbol", text: "†" },
  ddag: { role: "symbol", text: "‡" },
  copyright: { role: "symbol", text: "©" },
  pounds: { role: "symbol", text: "£" },
  textbackslash: { role: "symbol", text: "\\" },
  textasciitilde: { role: "symbol", text: "~" },
  textasciicircum: { role: "symbol", text: "^" },
  textbar: { role: "symbol", text: "|" },
  textless: { role: "symbol", text: "<" },
  textgreater: { role: "symbol", text: ">" },
  textendash: { role: "symbol", text: "–" },
  textemdash: { role: "symbol", text: "—" },
  textquoteleft: { role: "symbol", text: "‘" },
  textquoteright: { role: "symbol", text: "’" },
  textquotedblleft: { role: "symbol", text: "“" },
  textquotedblright: { role: "symbol", text: "”" },
  LaTeX: { role: "symbol", text: "LaTeX" },
  LaTeXe: { role: "symbol", text: "LaTeX2e" },
  TeX: { role: "symbol", text: "TeX" },
  " ": { role: "symbol", text: " " },

  "\\": { role: "special", id: "linebreak" },
  newline: { role: "special", id: "linebreak" },
  newpage: { role: "special", id: "pagebreak" },
  clearpage: { role: "special", id: "pagebreak" },
  cleardoublepage: { role: "special", id: "pagebreak" },
  pagebreak: { role: "special", id: "pagebreak" },
  noindent: { role: "special", id: "noindent" },
  today: { role: "special", id: "today" },
  verb: { role: "special", id: "verb" },
  protect: { role: "special", id: "ignore" },
  relax: { role: "special", id: "ignore" },
  ignorespaces: { role: "special", id: "ignore" },

  centering: unimplemented("centred text is out of scope for brief 37"),
  bibitem: unimplemented("\\bibitem is only recognised inside a thebibliography environment"),
  textsc: unimplemented("the engine ships no small-caps face"),
  textsl: unimplemented("the engine ships no slanted face distinct from italic"),
  scshape: unimplemented("the engine ships no small-caps face"),
  slshape: unimplemented("the engine ships no slanted face distinct from italic"),
  marginpar: unimplemented("margin notes are out of scope"),
  footnotemark: unimplemented("only the combined \\footnote form is implemented"),
  footnotetext: unimplemented("only the combined \\footnote form is implemented"),
  thanks: unimplemented("title-page footnotes are out of scope for brief 37"),
  and: unimplemented("multiple authors are out of scope for brief 37"),
  hspace: unimplemented("explicit spacing is out of scope for brief 37"),
  vspace: unimplemented("explicit spacing is out of scope for brief 37"),
  hfill: unimplemented("explicit spacing is out of scope for brief 37"),
  vfill: unimplemented("explicit spacing is out of scope for brief 37"),
  smallskip: unimplemented("explicit spacing is out of scope for brief 37"),
  medskip: unimplemented("explicit spacing is out of scope for brief 37"),
  bigskip: unimplemented("explicit spacing is out of scope for brief 37"),
  linebreak: unimplemented("only the \\\\ form of a forced line break is implemented"),
  nolinebreak: unimplemented("break suppression is out of scope for brief 37"),
  pagestyle: unimplemented("page styles are out of scope for brief 37"),
  thispagestyle: unimplemented("page styles are out of scope for brief 37"),
  textwidth: unimplemented(
    "length registers are out of scope, except as \\includegraphics's width=/height= and a p{} column's width",
  ),
  linewidth: unimplemented(
    "length registers are out of scope, except as \\includegraphics's width=/height= and a p{} column's width",
  ),
  columnwidth: unimplemented(
    "length registers are out of scope, except as \\includegraphics's width=/height= and a p{} column's width",
  ),
  textheight: unimplemented(
    "length registers are out of scope, except as \\includegraphics's width=/height= and a p{} column's width",
  ),
  setlength: unimplemented("length registers are out of scope"),
  addtolength: unimplemented("length registers are out of scope"),
  newcounter: unimplemented("user counters are out of scope for brief 37"),
  setcounter: unimplemented("counter assignment is out of scope for brief 37"),
  addtocounter: unimplemented("counter assignment is out of scope for brief 37"),
  stepcounter: unimplemented("counter assignment is out of scope for brief 37"),
  refstepcounter: unimplemented("counter assignment is out of scope for brief 37"),
  appendix: unimplemented("appendix numbering is out of scope for brief 37"),
  chapter: unimplemented("only the article class is implemented, and it has no \\chapter"),
  part: unimplemented("part-level sectioning is out of scope for brief 37"),
  index: unimplemented("index packages are out of scope"),
  glossary: unimplemented("glossary packages are out of scope"),
  newtheorem: unimplemented(
    "theorem environments are out of scope for brief 37, and \\newtheorem is on brief 40's Out list",
  ),
  usetikzlibrary: unimplemented("TikZ/pgf is out of scope"),
  theoremstyle: unimplemented("theorem environments are on brief 40's Out list"),
  newtheoremstyle: unimplemented("theorem environments are on brief 40's Out list"),
  qedhere: unimplemented("theorem environments are on brief 40's Out list"),
  colorbox: unimplemented("colour is out of scope for brief 37"),
  textcolor: unimplemented("colour is out of scope for brief 37"),
  href: unimplemented("hyperlinks are out of scope for brief 37"),
  url: unimplemented("hyperlinks are out of scope for brief 37"),

  rotatebox: unimplemented("graphicx's \\rotatebox is out of scope for brief 39; images are placed unrotated"),
  toprule: unimplemented("the booktabs package is out of scope for brief 39; only \\hline and \\cline are implemented"),
  midrule: unimplemented("the booktabs package is out of scope for brief 39; only \\hline and \\cline are implemented"),
  bottomrule: unimplemented(
    "the booktabs package is out of scope for brief 39; only \\hline and \\cline are implemented",
  ),
  cmidrule: unimplemented(
    "the booktabs package is out of scope for brief 39; only \\hline and \\cline are implemented",
  ),
  multirow: unimplemented("the multirow package is out of scope for brief 39; every cell spans exactly one row"),
  subcaption: unimplemented("the subcaption package is out of scope for brief 39"),

  def: texProgramming(),
  gdef: texProgramming(),
  edef: texProgramming(),
  xdef: texProgramming(),
  let: texProgramming(),
  catcode: texProgramming(),
  expandafter: texProgramming(),
  noexpand: texProgramming(),
  csname: texProgramming(),
  endcsname: texProgramming(),
  newif: texProgramming(),
  ifx: texProgramming(),
  ifnum: texProgramming(),
  fi: texProgramming(),
  else: texProgramming(),
  advance: texProgramming(),
  multiply: texProgramming(),
  divide: texProgramming(),
  count: texProgramming(),
  dimen: texProgramming(),
  newcount: texProgramming(),
  newdimen: texProgramming(),
  hbox: texProgramming(),
  vbox: texProgramming(),
  makeatletter: texProgramming(),
  makeatother: texProgramming(),
  write: texProgramming(),
  immediate: texProgramming(),
  openout: texProgramming(),
  special: texProgramming(),
};

/** The commands that *define* macros. Handled by the expander, never the builder. */
export const DEFINITION_COMMANDS: ReadonlySet<string> = new Set(["newcommand", "renewcommand", "providecommand"]);

/**
 * Names whose redefinition would change counter or list-label formatting.
 * Redefining one is valid LaTeX that this engine does not honour, and the
 * failure would otherwise be *silent wrong output* rather than a missing
 * feature — the exact thing D38 forbids. So the definition is still recorded
 * (in case the document also uses the name directly) and a diagnostic is
 * raised.
 */
export const FORMATTING_HOOKS: ReadonlySet<string> = new Set([
  "thesection",
  "thesubsection",
  "thesubsubsection",
  "theparagraph",
  "thepage",
  "thefootnote",
  "theequation",
  "theenumi",
  "theenumii",
  "theenumiii",
  "theenumiv",
  "labelitemi",
  "labelitemii",
  "labelitemiii",
  "labelitemiv",
  "labelenumi",
  "labelenumii",
  "labelenumiii",
  "labelenumiv",
  "contentsname",
  "refname",
  "abstractname",
  "figurename",
  "tablename",
]);

export type EnvironmentSpec =
  | { role: "list"; variant: ListVariant }
  | { role: "float"; class: FloatClass; spanning: boolean }
  | { role: "special"; id: "document" | "abstract" | "verbatim" | "tabular" | "thebibliography" }
  | { role: "display-math"; variant: DisplayMathVariant }
  | { role: "math-only" }
  | { role: "unsupported"; detail: string };

function mathEnvironmentRows(): Record<string, EnvironmentSpec> {
  const rows: Record<string, EnvironmentSpec> = {};
  for (const [name, variant] of Object.entries(MATH_ENVIRONMENTS)) {
    rows[name] = variant === null ? { role: "math-only" } : { role: "display-math", variant };
  }
  for (const [name, detail] of Object.entries(DECLINED_MATH_ENVIRONMENTS)) {
    rows[name] = { role: "unsupported", detail };
  }
  return rows;
}

export const BUILTIN_ENVIRONMENTS: Readonly<Record<string, EnvironmentSpec>> = {
  ...mathEnvironmentRows(),

  document: { role: "special", id: "document" },
  abstract: { role: "special", id: "abstract" },
  verbatim: { role: "special", id: "verbatim" },
  itemize: { role: "list", variant: "itemize" },
  enumerate: { role: "list", variant: "enumerate" },
  description: { role: "list", variant: "description" },

  figure: { role: "float", class: "figure", spanning: false },
  "figure*": { role: "float", class: "figure", spanning: true },
  table: { role: "float", class: "table", spanning: false },
  "table*": { role: "float", class: "table", spanning: true },
  tabular: { role: "special", id: "tabular" },
  thebibliography: { role: "special", id: "thebibliography" },

  wrapfigure: { role: "unsupported", detail: "text wrapped around a float is out of scope (brief 39's Out list)" },
  tabularx: { role: "unsupported", detail: "only plain tabular is implemented (brief 39's Out list)" },
  longtable: { role: "unsupported", detail: "only plain tabular is implemented (brief 39's Out list)" },
  subfigure: { role: "unsupported", detail: "the subcaption package is out of scope for brief 39" },
  math: {
    role: "unsupported",
    detail:
      "this engine reads inline math as $…$ or \\(…\\); the math environment would need its body re-parsed in math mode, so write \\(…\\) instead",
  },
  eqnarray: {
    role: "unsupported",
    detail: "eqnarray is deprecated even in LaTeX and is not on brief 40's In list; align sets the same thing",
  },
  center: { role: "unsupported", detail: "centred text is out of scope for brief 37" },
  flushleft: { role: "unsupported", detail: "ragged text is out of scope for brief 37" },
  flushright: { role: "unsupported", detail: "ragged text is out of scope for brief 37" },
  quote: { role: "unsupported", detail: "block quotations are out of scope for brief 37" },
  quotation: { role: "unsupported", detail: "block quotations are out of scope for brief 37" },
  verse: { role: "unsupported", detail: "verse is out of scope for brief 37" },
  minipage: { role: "unsupported", detail: "boxes are out of scope for brief 37" },
  tikzpicture: { role: "unsupported", detail: "TikZ/pgf is out of scope" },
  lstlisting: { role: "unsupported", detail: "the listings package is out of scope; use verbatim" },
  Verbatim: { role: "unsupported", detail: "the fancyvrb package is out of scope; use verbatim" },
  multicols: { role: "unsupported", detail: "multi-column layout is out of scope" },
  titlepage: { role: "unsupported", detail: "custom title pages are out of scope for brief 37" },
  list: { role: "unsupported", detail: "the generic list environment is out of scope for brief 37" },
  trivlist: { role: "unsupported", detail: "the generic list environment is out of scope for brief 37" },
  picture: { role: "unsupported", detail: "the picture environment is out of scope" },
  theorem: {
    role: "unsupported",
    detail: "theorem environments are out of scope for brief 37, and are on brief 40's Out list",
  },
  proof: {
    role: "unsupported",
    detail: "theorem environments are out of scope for brief 37, and are on brief 40's Out list",
  },
  lemma: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
  corollary: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
  proposition: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
  definition: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
  remark: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
  example: { role: "unsupported", detail: "theorem environments are on brief 40's Out list" },
};

export function lookupCommand(name: string): BuiltinSpec | undefined {
  return Object.prototype.hasOwnProperty.call(BUILTIN_COMMANDS, name) ? BUILTIN_COMMANDS[name] : undefined;
}

export function lookupEnvironment(name: string): EnvironmentSpec | undefined {
  return Object.prototype.hasOwnProperty.call(BUILTIN_ENVIRONMENTS, name) ? BUILTIN_ENVIRONMENTS[name] : undefined;
}

/** Whether the engine has *heard of* a command, whatever it does with it. */
export function isKnownCommand(name: string): boolean {
  return DEFINITION_COMMANDS.has(name) || lookupCommand(name) !== undefined;
}
