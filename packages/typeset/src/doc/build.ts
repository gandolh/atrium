import type { Argument, CommandNode, EnvironmentNode, LatexNode, MathNode } from "../parse/index.ts";
import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import { error, info, unsupported, warning, wholeFile } from "../diagnostics.ts";
import type { Budget } from "../macro/budget.ts";
import { spend } from "../macro/budget.ts";
import type { BuiltinSpec, SpecialId } from "../macro/builtins.ts";
import {
  DECLINED_MATH_COMMANDS,
  DECLINED_MATH_ENVIRONMENTS,
  lookupCommand,
  lookupEnvironment,
} from "../macro/builtins.ts";
import { mergeAdjacentText } from "../macro/expand.ts";
import type {
  BibItem,
  BibliographyBlock,
  Block,
  CitationInline,
  CitationStyle,
  DisplayMathVariant,
  DocumentLength,
  FloatClass,
  FloatListEntry,
  FloatPlacement,
  FloatPlacementLetter,
  FontSelection,
  ImageSizing,
  Inline,
  LabelInfo,
  LengthRegister,
  ListItem,
  ListVariant,
  MathLine,
  PackageUse,
  ParagraphBlock,
  ReferenceInline,
  TableCell,
  TableColumn,
  TableColumnSpec,
  TableRow,
  TableRule,
  TextStyle,
  TocEntry,
  FootnoteInline,
  HeadingLevel,
} from "./model.ts";
import {
  DEFAULT_FLOAT_PLACEMENT,
  DEFAULT_TEXT_STYLE,
  HEADING_DEPTH,
  SECTION_NUMBER_DEPTH,
  UNRESOLVED_CITATION,
  UNRESOLVED_REFERENCE,
  captionMarker,
  cloneStyle,
  equationMarker,
  headingMarker,
  isMultiLineDisplay,
  isNumberedDisplay,
  labelMarker,
} from "./model.ts";
import type { Counters } from "./counters.ts";
import {
  createCounters,
  enumCounter,
  enumReferenceText,
  floatCounter,
  formatEnumLabel,
  formatEquationNumber,
  formatFloatNumber,
  formatHeadingNumber,
  headingCounter,
  isNumbered,
  reset,
  step,
} from "./counters.ts";
import { IMPLEMENTED_BIB_STYLE } from "./bib.ts";
import { scanTextRun } from "./text.ts";

const ALLOWED_PACKAGES: Readonly<Record<string, string | null>> = {
  geometry: null,
  inputenc: "the engine always reads UTF-8",
  fontenc: "the engine always sets Latin Modern",
  lmodern: "the engine always sets Latin Modern",
  textcomp: "the engine always sets Latin Modern",
};

const MAX_NESTING = 200;
const MAX_LIST_DEPTH = 6;
const MAX_VARIANT_DEPTH = 4;

interface BuildState {
  file: string;
  diagnostics: Diagnostic[];
  budget: Budget;
  counters: Counters;
  labels: Map<string, LabelInfo>;
  /**
   * LaTeX's `\@currentlabel`: what a `\label` written *now* would record. Set
   * by whatever last stepped a counter — a heading, a list item, a footnote.
   */
  currentLabel: string | null;
  /** Names the current label site for diagnostics ("section 2.1"). */
  currentLabelKind: string;
  toc: TocEntry[];
  footnotes: FootnoteInline[];
  /** Every `\ref`/`\pageref`, for the second pass. */
  references: ReferenceInline[];
  headings: number;
  title: Inline[] | null;
  author: Inline[] | null;
  date: Inline[] | null;
  packages: PackageUse[];
  documentClass: string | null;
  classOptions: string;
  classLoc: SourceRef | null;
  listDepth: number;
  /** Per-variant nesting, tracked separately because LaTeX's labels are. */
  variantDepth: Record<ListVariant, number>;
  /**
   * The float being walked, or null outside one. `\caption` reads
   * this to know which counter to step and which `\listof...` to join, and
   * refuses outright when it is null — a caption with no float has no number,
   * and printing it unnumbered would be silently wrong output.
   */
  float: { floatClass: FloatClass; construct: string } | null;
  /** Every `\caption`, in document order, for `\listoffigures`/`\listoftables`. */
  floatList: FloatListEntry[];
  /** How many captions have been built, so each gets its own marker name. */
  captions: number;
  /**
   * How many *numbered equation lines* have been built, so each gets its own
   * marker name. Not the same as `counters.equation`: they agree today, and
   * would stop agreeing the moment anything resets the counter (`\numberwithin`
   * is a diagnostic, but a marker name must be unique whatever the number is).
   */
  equations: number;
  /** Every `\cite`/`\citep`/`\citet`/`\nocite`, for the bibliography pass. */
  citations: CitationInline[];
  /**
   * Every `\bibliography` and `thebibliography` block, kept by reference so
   * `doc/index.ts` can fill in `content` once the whole document is walked and
   * every cited key is therefore known.
   */
  bibliographies: BibliographyBlock[];
  /** `\bibliographystyle`'s argument, wherever in the document it was written. */
  bibliographyStyle: string | null;
}

export function createBuildState(file: string, diagnostics: Diagnostic[], budget: Budget): BuildState {
  return {
    file,
    diagnostics,
    budget,
    counters: createCounters(),
    labels: new Map(),
    currentLabel: null,
    currentLabelKind: "document",
    toc: [],
    footnotes: [],
    references: [],
    headings: 0,
    title: null,
    author: null,
    date: null,
    packages: [],
    documentClass: null,
    classOptions: "",
    classLoc: null,
    listDepth: 0,
    variantDepth: { itemize: 0, enumerate: 0, description: 0 },
    float: null,
    floatList: [],
    captions: 0,
    equations: 0,
    citations: [],
    bibliographies: [],
    bibliographyStyle: null,
  };
}

export type { BuildState };

interface Sink {
  blocks: Block[];
  para: Inline[];
  paraLoc: SourceRef | null;
  indent: boolean;
  style: TextStyle;
}

function createSink(style: TextStyle): Sink {
  return { blocks: [], para: [], paraLoc: null, indent: true, style: cloneStyle(style) };
}

function emit(sink: Sink, inline: Inline): void {
  if (sink.paraLoc === null) sink.paraLoc = inline.loc;
  sink.para.push(inline);
}

function emitSpace(sink: Sink, loc: SourceRef): void {
  if (sink.para.length === 0) return;
  const last = sink.para[sink.para.length - 1];
  if (last === undefined || last.kind === "space" || last.kind === "linebreak") return;
  sink.para.push({ kind: "space", style: cloneStyle(sink.style), loc });
}

function flush(sink: Sink, indentNext = true): void {
  while (sink.para.at(-1)?.kind === "space") sink.para.pop();
  if (sink.para.length > 0) {
    const block: ParagraphBlock = {
      kind: "paragraph",
      content: sink.para,
      indent: sink.indent,
      loc: sink.paraLoc ?? { file: "", line: 0 },
    };
    sink.blocks.push(block);
  }
  sink.para = [];
  sink.paraLoc = null;
  sink.indent = indentNext;
}

function pushBlock(sink: Sink, block: Block, indentNext = true): void {
  flush(sink, indentNext);
  sink.blocks.push(block);
}

export function walkBlocks(nodes: readonly LatexNode[], st: BuildState, style: TextStyle, depth = 0): Block[] {
  const sink = createSink(style);
  emitNodes(nodes, sink, st, depth);
  flush(sink);
  return sink.blocks;
}

/**
 * Walk a list that may only produce horizontal material — a heading's title, a
 * `\item`'s term, `\title`'s argument. Block content there is a real mistake in
 * the source, so it is reported rather than silently relocated.
 */
export function walkInlines(
  nodes: readonly LatexNode[],
  st: BuildState,
  style: TextStyle,
  where: string,
  depth = 0,
): Inline[] {
  const blocks = walkBlocks(nodes, st, style, depth);
  const out: Inline[] = [];
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      if (out.length > 0) out.push({ kind: "space", style: cloneStyle(style), loc: block.loc });
      for (const inline of block.content) out.push(inline);
      continue;
    }
    if (block.kind === "marker") {
      out.push({ kind: "marker", name: block.name, loc: block.loc });
      continue;
    }
    st.diagnostics.push(error("syntax", block.loc, `a ${block.kind} cannot appear in ${where}`, where));
  }
  return out;
}

function emitNodes(nodes: readonly LatexNode[], sink: Sink, st: BuildState, depth: number): void {
  if (depth > MAX_NESTING) {
    reportStop(st, nodes[0]?.loc.start, `source nesting is deeper than ${MAX_NESTING} levels`);
    return;
  }
  let i = 0;
  while (i < nodes.length) {
    if (!spend(st.budget)) {
      reportStop(st, nodes[i]?.loc.start);
      return;
    }
    const node = nodes[i];
    if (node === undefined) break;
    switch (node.type) {
      case "text": {
        const chunks: { value: string; loc: SourceRef; at: number }[] = [];
        let value = "";
        while (i < nodes.length && nodes[i]?.type === "text") {
          const t = nodes[i] as Extract<LatexNode, { type: "text" }>;
          chunks.push({ value: t.value, loc: t.loc.start, at: value.length });
          value += t.value;
          i++;
        }
        const locAt = (offset: number): SourceRef => {
          let found = chunks[0]?.loc ?? node.loc.start;
          for (const c of chunks) {
            if (c.at <= offset) found = c.loc;
            else break;
          }
          return found;
        };
        for (const seg of scanTextRun(value)) {
          if (seg.kind === "tie") emit(sink, { kind: "tie", style: cloneStyle(sink.style), loc: locAt(seg.offset) });
          else emit(sink, { kind: "text", text: seg.text, style: cloneStyle(sink.style), loc: locAt(seg.offset) });
        }
        continue;
      }
      case "whitespace":
        emitSpace(sink, node.loc.start);
        break;
      case "parbreak":
        flush(sink);
        break;
      case "comment":
        break;
      case "escaped":
        emit(sink, { kind: "text", text: node.char, style: cloneStyle(sink.style), loc: node.loc.start });
        break;
      case "group": {
        const saved = cloneStyle(sink.style);
        emitNodes(node.body, sink, st, depth + 1);
        sink.style = saved;
        break;
      }
      case "math":
        applyMath(node, sink, st, depth);
        break;
      case "command": {
        if ((node.name === "begin" || node.name === "end") && nodes[i + 1]?.type === "group") i++;
        const adopted = adoptSiblingGroup(nodes, i, st);
        if (adopted !== null) {
          applyCommand(adopted.cmd, sink, st, depth);
          i += adopted.consumed + 1;
          continue;
        }
        applyCommand(node, sink, st, depth);
        break;
      }
      case "environment":
        applyEnvironment(node, sink, st, depth);
        break;
      case "unknown":
        applyUnknown(node.originalType, node.raw, node.loc.start, sink, st);
        break;
    }
    i++;
  }
}

function applyUnknown(originalType: string, raw: string, at: SourceRef, sink: Sink, st: BuildState): void {
  if (originalType === "verbatim") {
    pushBlock(sink, { kind: "verbatim", lines: verbatimLines(raw), loc: at });
    return;
  }
  if (originalType === "verb") {
    const style: TextStyle = { font: { ...sink.style.font, family: "mono" }, underline: false };
    emit(sink, { kind: "text", text: raw, style, loc: at });
    return;
  }
  st.diagnostics.push(unsupported(at, originalType, "the parser produced a construct this engine has no model for"));
}

function verbatimLines(raw: string): string[] {
  const lines = raw.split("\n");
  if (lines.length > 0 && lines[0] === "") lines.shift();
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function applyCommand(cmd: CommandNode, sink: Sink, st: BuildState, depth: number): void {
  const at = cmd.loc.start;
  const spec = lookupCommand(cmd.name);
  if (spec === undefined) {
    st.diagnostics.push(
      error(
        "undefined-command",
        at,
        `\\${cmd.name} is not defined — check the spelling, or define it with \\newcommand`,
        `\\${cmd.name}`,
      ),
    );
    return;
  }
  switch (spec.role) {
    case "unsupported":
      st.diagnostics.push(unsupported(at, `\\${cmd.name}`, spec.detail));
      return;
    case "math-only":
      st.diagnostics.push(unsupported(at, `\\${cmd.name}`, MATH_ONLY_DETAIL));
      return;
    case "symbol":
      if (spec.text === " ") emitSpace(sink, at);
      else emit(sink, { kind: "text", text: spec.text, style: cloneStyle(sink.style), loc: at });
      return;
    case "style-declaration":
      sink.style = applyFontDelta(sink.style, spec);
      return;
    case "text-style": {
      const arg = mandatoryArgument(cmd);
      if (arg === null) {
        st.diagnostics.push(error("syntax", at, `\\${cmd.name} needs an argument`, `\\${cmd.name}`));
        return;
      }
      const saved = cloneStyle(sink.style);
      sink.style = applyFontDelta(sink.style, spec);
      emitNodes(arg.content, sink, st, depth + 1);
      sink.style = saved;
      return;
    }
    case "section":
      applySection(cmd, spec.level, sink, st, depth);
      return;
    case "special":
      applySpecial(spec.id, cmd, sink, st, depth);
      return;
  }
}

function applyFontDelta(
  style: TextStyle,
  spec: Extract<BuiltinSpec, { role: "text-style" | "style-declaration" }>,
): TextStyle {
  if (spec.role === "style-declaration" && spec.reset === true) return cloneStyle(DEFAULT_TEXT_STYLE);
  const font: FontSelection = { ...style.font, ...(spec.font ?? {}) };
  if (spec.emph === true) {
    font.slant = style.font.slant === "italic" ? "upright" : "italic";
  }
  const underline = style.underline || (spec.role === "text-style" && spec.underline === true);
  return { font, underline };
}

function applySection(cmd: CommandNode, level: HeadingLevel, sink: Sink, st: BuildState, depth: number): void {
  const at = cmd.loc.start;
  const titleArg = mandatoryArgument(cmd);
  if (titleArg === null) {
    st.diagnostics.push(error("syntax", at, `\\${cmd.name} needs a title argument`, `\\${cmd.name}`));
    return;
  }
  if (cmd.args.some((a) => a.bracket === "[")) {
    st.diagnostics.push(
      unsupported(at, `\\${cmd.name}[...]`, "a separate short title for the table of contents is not implemented"),
    );
  }
  const starred = isStarred(cmd);
  const numbered = !starred && isNumbered(level);
  let number: string | null = null;
  if (numbered) {
    step(st.counters, headingCounter(level));
    number = formatHeadingNumber(st.counters, level);
    st.currentLabel = number;
    st.currentLabelKind = cmd.name;
  }
  const marker = headingMarker(st.headings);
  st.headings += 1;
  const title = walkInlines(titleArg.content, st, boldStyle(), `\\${cmd.name}`, depth + 1);
  pushBlock(sink, { kind: "heading", level, number, title, marker, loc: at }, false);
  if (!starred && HEADING_DEPTH[level] <= SECTION_NUMBER_DEPTH) {
    st.toc.push({ level, number, title, marker });
  }
}

function applySpecial(id: SpecialId, cmd: CommandNode, sink: Sink, st: BuildState, depth: number): void {
  const at = cmd.loc.start;
  switch (id) {
    case "ignore":
      return;
    case "documentclass":
      st.diagnostics.push(
        error("syntax", at, "\\documentclass belongs in the preamble, before \\begin{document}", "\\documentclass"),
      );
      return;
    case "usepackage":
      st.diagnostics.push(
        error("syntax", at, "\\usepackage belongs in the preamble, before \\begin{document}", "\\usepackage"),
      );
      return;
    case "title":
    case "author":
    case "date": {
      const arg = mandatoryArgument(cmd);
      if (arg === null) {
        st.diagnostics.push(error("syntax", at, `\\${cmd.name} needs an argument`, `\\${cmd.name}`));
        return;
      }
      const value = walkInlines(arg.content, st, DEFAULT_TEXT_STYLE, `\\${cmd.name}`, depth + 1);
      if (id === "title") st.title = value;
      else if (id === "author") st.author = value;
      else st.date = value;
      return;
    }
    case "maketitle": {
      if (st.title === null) {
        st.diagnostics.push(
          warning("syntax", at, "\\maketitle with no \\title — the title block will be empty", "\\maketitle"),
        );
      }
      if (st.date === null) {
        st.diagnostics.push(
          warning(
            "unsupported",
            at,
            "no \\date was given and this engine has no clock, so no date is printed",
            "\\maketitle",
          ),
        );
      }
      pushBlock(
        sink,
        {
          kind: "title",
          title: st.title ?? [],
          author: st.author ?? [],
          date: st.date,
          loc: at,
        },
        false,
      );
      return;
    }
    case "tableofcontents":
      pushBlock(sink, { kind: "toc", loc: at });
      return;
    case "listoffigures":
    case "listoftables":
      pushBlock(sink, { kind: "listof", floatClass: id === "listoffigures" ? "figure" : "table", loc: at });
      return;
    case "caption":
      applyCaption(cmd, sink, st, depth);
      return;
    case "includegraphics":
      applyIncludeGraphics(cmd, sink, st);
      return;
    case "cite":
    case "citep":
    case "citet":
    case "nocite":
      applyCitation(id, cmd, sink, st);
      return;
    case "bibliography":
      applyBibliographyCommand(cmd, sink, st);
      return;
    case "bibliographystyle": {
      const arg = mandatoryArgument(cmd);
      const style = arg === null ? "" : plainText(arg.content).trim();
      if (style.length === 0) {
        st.diagnostics.push(
          error(
            "syntax",
            at,
            "\\bibliographystyle needs a style name, e.g. \\bibliographystyle{plain}",
            "\\bibliographystyle",
          ),
        );
      } else {
        st.bibliographyStyle = style;
      }
      if (style.length > 0 && style !== IMPLEMENTED_BIB_STYLE) {
        st.diagnostics.push(
          unsupported(
            at,
            `\\bibliographystyle{${style}}`,
            `only the numeric \`${IMPLEMENTED_BIB_STYLE}\` style is implemented; author-year styles and .bst files are out of scope`,
          ),
        );
        return;
      }
      return;
    }
    case "label": {
      const arg = mandatoryArgument(cmd);
      if (arg === null) {
        st.diagnostics.push(error("syntax", at, "\\label needs a key", "\\label"));
        return;
      }
      const key = plainText(arg.content).trim();
      if (key.length === 0) {
        st.diagnostics.push(error("syntax", at, "\\label needs a non-empty key", "\\label"));
        return;
      }
      if (st.labels.has(key)) {
        st.diagnostics.push(
          error("duplicate-label", at, `\\label{${key}} was already defined; the first definition wins`, "\\label"),
        );
        return;
      }
      if (st.currentLabel === null) {
        st.diagnostics.push(
          warning(
            "undefined-reference",
            at,
            `\\label{${key}} is not inside anything numbered, so \\ref{${key}} has no number to print`,
            "\\label",
          ),
        );
      }
      const marker = labelMarker(key);
      st.labels.set(key, { key, text: st.currentLabel ?? UNRESOLVED_REFERENCE, marker, loc: at });
      if (sink.para.length > 0) emit(sink, { kind: "marker", name: marker, loc: at });
      else pushBlock(sink, { kind: "marker", name: marker, loc: at }, sink.indent);
      return;
    }
    case "ref":
    case "pageref": {
      const arg = mandatoryArgument(cmd);
      if (arg === null) {
        st.diagnostics.push(error("syntax", at, `\\${cmd.name} needs a key`, `\\${cmd.name}`));
        return;
      }
      const key = plainText(arg.content).trim();
      const reference: ReferenceInline = {
        kind: "reference",
        refKind: id,
        key,
        text: UNRESOLVED_REFERENCE,
        style: cloneStyle(sink.style),
        loc: at,
      };
      st.references.push(reference);
      emit(sink, reference);
      return;
    }
    case "footnote": {
      const arg = mandatoryArgument(cmd);
      if (arg === null) {
        st.diagnostics.push(error("syntax", at, "\\footnote needs its text", "\\footnote"));
        return;
      }
      const number = step(st.counters, "footnote");
      const label = String(number);
      const savedLabel = st.currentLabel;
      const savedKind = st.currentLabelKind;
      st.currentLabel = label;
      st.currentLabelKind = "footnote";
      const content = walkBlocks(arg.content, st, DEFAULT_TEXT_STYLE, depth + 1);
      st.currentLabel = savedLabel;
      st.currentLabelKind = savedKind;
      const footnote: FootnoteInline = {
        kind: "footnote",
        number,
        label,
        content,
        style: cloneStyle(sink.style),
        loc: at,
      };
      st.footnotes.push(footnote);
      emit(sink, footnote);
      return;
    }
    case "item":
      st.diagnostics.push(error("syntax", at, "\\item appears outside itemize, enumerate or description", "\\item"));
      return;
    case "linebreak":
      if (cmd.args.some((a) => a.bracket === "[")) {
        st.diagnostics.push(unsupported(at, "\\\\[...]", "extra vertical space on a line break is not implemented"));
      }
      emit(sink, { kind: "linebreak", loc: at });
      return;
    case "pagebreak":
      pushBlock(sink, { kind: "pagebreak", loc: at });
      return;
    case "noindent":
      if (sink.para.length === 0) sink.indent = false;
      return;
    case "today":
      st.diagnostics.push(
        warning(
          "unsupported",
          at,
          "this engine performs no I/O and has no clock, so \\today prints nothing",
          "\\today",
        ),
      );
      return;
    case "verb":
      st.diagnostics.push(unsupported(at, "\\verb", "this form of \\verb was not recognised by the parser"));
      return;
    case "stray-environment":
      st.diagnostics.push(
        error(
          "syntax",
          at,
          `\\${cmd.name} could not be paired with its partner, so the environment it names is not set`,
          `\\${cmd.name}`,
        ),
      );
      return;
  }
}

function applyEnvironment(env: EnvironmentNode, sink: Sink, st: BuildState, depth: number): void {
  const at = env.loc.start;
  const spec = lookupEnvironment(env.name);
  if (spec === undefined) {
    st.diagnostics.push(
      error(
        "undefined-environment",
        at,
        `the environment \`${env.name}\` is not defined — check the spelling`,
        env.name,
      ),
    );
    return;
  }
  if (spec.role === "unsupported") {
    st.diagnostics.push(unsupported(at, env.name, spec.detail));
    return;
  }
  if (spec.role === "list") {
    applyList(env, spec.variant, sink, st, depth);
    return;
  }
  if (spec.role === "float") {
    applyFloat(env, spec.class, spec.spanning, sink, st, depth);
    return;
  }
  if (spec.role === "display-math") {
    applyDisplayMath(env, spec.variant, sink, st, depth);
    return;
  }
  if (spec.role === "math-only") {
    st.diagnostics.push(unsupported(at, env.name, MATH_ONLY_DETAIL));
    return;
  }
  switch (spec.id) {
    case "document": {
      const saved = cloneStyle(sink.style);
      emitNodes(env.body, sink, st, depth + 1);
      sink.style = saved;
      return;
    }
    case "abstract":
      pushBlock(
        sink,
        { kind: "abstract", content: walkBlocks(env.body, st, DEFAULT_TEXT_STYLE, depth + 1), loc: at },
        false,
      );
      return;
    case "verbatim":
      pushBlock(sink, { kind: "verbatim", lines: verbatimLines(plainText(env.body)), loc: at });
      return;
    case "tabular":
      applyTabular(env, sink, st, depth);
      return;
    case "thebibliography":
      applyThebibliography(env, sink, st, depth);
      return;
  }
}

function applyList(env: EnvironmentNode, variant: ListVariant, sink: Sink, st: BuildState, depth: number): void {
  const at = env.loc.start;
  const listDepth = st.listDepth + 1;
  const variantDepth = st.variantDepth[variant] + 1;
  if (listDepth > MAX_LIST_DEPTH || variantDepth > MAX_VARIANT_DEPTH) {
    st.diagnostics.push(
      error(
        "syntax",
        at,
        `lists may nest ${MAX_LIST_DEPTH} deep and ${MAX_VARIANT_DEPTH} deep in one kind; this \`${env.name}\` is ${listDepth} and ${variantDepth}`,
        env.name,
      ),
    );
    return;
  }
  if (env.args.some((a) => a.bracket === "[")) {
    st.diagnostics.push(unsupported(at, `${env.name}[...]`, "list options are not implemented"));
  }
  if (variant === "enumerate") reset(st.counters, enumCounter(variantDepth));

  const savedDepth = st.listDepth;
  const savedVariantDepth = st.variantDepth[variant];
  st.listDepth = listDepth;
  st.variantDepth[variant] = variantDepth;
  const items: ListItem[] = [];
  for (const node of env.body) {
    if (!spend(st.budget)) {
      reportStop(st, node.loc.start);
      break;
    }
    if (node.type === "whitespace" || node.type === "parbreak" || node.type === "comment") continue;
    if (node.type === "command" && node.name === "item") {
      items.push(buildItem(node, variant, variantDepth, st, depth + 1));
      continue;
    }
    st.diagnostics.push(
      error("syntax", node.loc.start, `content in \`${env.name}\` before the first \\item`, env.name),
    );
  }
  st.listDepth = savedDepth;
  st.variantDepth[variant] = savedVariantDepth;

  if (items.length === 0) {
    st.diagnostics.push(warning("syntax", at, `\`${env.name}\` has no \\item`, env.name));
    return;
  }
  pushBlock(sink, { kind: "list", variant, depth: listDepth, variantDepth, items, loc: at });
}

function buildItem(
  cmd: CommandNode,
  variant: ListVariant,
  variantDepth: number,
  st: BuildState,
  depth: number,
): ListItem {
  const at = cmd.loc.start;
  const optional = cmd.args.find((a) => a.bracket === "[");
  const last = cmd.args.length > 0 ? cmd.args[cmd.args.length - 1] : undefined;
  const bodyNodes = last !== undefined && last.bracket === null ? last.content : [];

  let label: Inline[] | null = null;
  if (variant === "enumerate") {
    const value = step(st.counters, enumCounter(variantDepth));
    st.currentLabel = enumReferenceText(st.counters, variantDepth);
    st.currentLabelKind = "item";
    label = [
      {
        kind: "text",
        text: formatEnumLabel(variantDepth, value),
        style: cloneStyle(DEFAULT_TEXT_STYLE),
        loc: at,
      },
    ];
    if (optional !== undefined) {
      st.diagnostics.push(
        unsupported(at, "\\item[...]", "a custom label on an enumerate item would break its numbering"),
      );
    }
  } else if (optional !== undefined) {
    label = walkInlines(optional.content, st, boldStyle(), "\\item[...]", depth + 1);
  } else if (variant === "description") {
    st.diagnostics.push(
      warning("syntax", at, "a description item with no \\item[term] has nothing to label it", "\\item"),
    );
  }

  return { label, content: walkBlocks(bodyNodes, st, DEFAULT_TEXT_STYLE, depth + 1), loc: at };
}

function applyCaption(cmd: CommandNode, sink: Sink, st: BuildState, depth: number): void {
  const at = cmd.loc.start;
  const float = st.float;
  if (float === null) {
    st.diagnostics.push(
      error(
        "syntax",
        at,
        "\\caption is only allowed inside a figure or table environment; there is no float here for it to number",
        "\\caption",
      ),
    );
    return;
  }
  const arg = mandatoryArgument(cmd);
  if (arg === null) {
    st.diagnostics.push(error("syntax", at, "\\caption needs its text", "\\caption"));
    return;
  }
  if (cmd.args.some((a) => a.bracket === "[")) {
    st.diagnostics.push(
      unsupported(
        at,
        "\\caption[...]",
        "a separate short caption for the list of figures or tables is not implemented",
      ),
    );
  }
  step(st.counters, floatCounter(float.floatClass));
  const number = formatFloatNumber(st.counters, float.floatClass);
  st.currentLabel = number;
  st.currentLabelKind = float.floatClass;
  const marker = captionMarker(st.captions);
  st.captions += 1;
  const content = walkInlines(arg.content, st, DEFAULT_TEXT_STYLE, "\\caption", depth + 1);
  st.floatList.push({ floatClass: float.floatClass, number, title: content, marker });
  pushBlock(sink, { kind: "caption", floatClass: float.floatClass, number, content, marker, loc: at });
}

function applyFloat(
  env: EnvironmentNode,
  floatClass: FloatClass,
  spanning: boolean,
  sink: Sink,
  st: BuildState,
  depth: number,
): void {
  const at = env.loc.start;
  if (st.float !== null) {
    st.diagnostics.push(
      error(
        "syntax",
        at,
        `a \`${env.name}\` cannot be nested inside a \`${st.float.construct}\`; LaTeX floats do not nest`,
        env.name,
      ),
    );
  }
  const placement = readFloatPlacement(env, st);
  const saved = st.float;
  st.float = { floatClass, construct: env.name };
  const content = walkBlocks(env.body, st, DEFAULT_TEXT_STYLE, depth + 1);
  st.float = saved;
  if (content.length === 0) {
    st.diagnostics.push(warning("syntax", at, `\`${env.name}\` is empty, so it sets nothing`, env.name));
  }
  pushBlock(sink, {
    kind: "float",
    floatClass,
    construct: env.name,
    spanning,
    placement,
    content,
    loc: at,
  });
}

function readFloatPlacement(env: EnvironmentNode, st: BuildState): FloatPlacement {
  const at = env.loc.start;
  const arg = env.args.find((a) => a.bracket === "[");
  if (arg === undefined) return { ...DEFAULT_FLOAT_PLACEMENT, letters: [...DEFAULT_FLOAT_PLACEMENT.letters] };

  const letters: FloatPlacementLetter[] = [];
  let override = false;
  for (const char of plainText(arg.content)) {
    if (char === " " || char === "\t" || char === "\n") continue;
    if (char === "!") {
      override = true;
      continue;
    }
    if (char === "h" || char === "t" || char === "b" || char === "p") {
      if (!letters.includes(char)) letters.push(char);
      continue;
    }
    if (char === "H") {
      st.diagnostics.push(
        unsupported(
          at,
          `${env.name}[H]`,
          "the float package's H (exactly here, never moved) placement is out of scope; write [h] and accept that it may move",
        ),
      );
      continue;
    }
    st.diagnostics.push(error("syntax", at, `\`${char}\` is not a float placement letter; use h, t, b or p`, env.name));
  }
  if (letters.length === 0) {
    st.diagnostics.push(
      warning(
        "syntax",
        at,
        `\`${env.name}\` was given no usable placement letter, so the class default (${DEFAULT_FLOAT_PLACEMENT.letters.join("")}) applies`,
        env.name,
      ),
    );
    return { letters: [...DEFAULT_FLOAT_PLACEMENT.letters], override, explicit: false };
  }
  return { letters, override, explicit: true };
}

function applyIncludeGraphics(cmd: CommandNode, sink: Sink, st: BuildState): void {
  const at = cmd.loc.start;
  const arg = mandatoryArgument(cmd);
  const path = arg === null ? "" : plainText(arg.content).trim();
  if (path.length === 0) {
    st.diagnostics.push(
      error("syntax", at, "\\includegraphics needs a file name, e.g. \\includegraphics{plot.png}", "\\includegraphics"),
    );
  }
  const options = cmd.args.find((a) => a.bracket === "[");
  const sizing = readImageSizing(options === undefined ? [] : options.content, at, st);
  emit(sink, { kind: "image", path, sizing, style: cloneStyle(sink.style), loc: at });
}

function readImageSizing(nodes: readonly LatexNode[], at: SourceRef, st: BuildState): ImageSizing {
  const sizing: ImageSizing = { width: null, height: null, scale: null };
  const raw = keyValueText(nodes).trim();
  if (raw.length === 0) return sizing;
  for (const part of raw.split(",")) {
    const text = part.trim();
    if (text.length === 0) continue;
    const eq = text.indexOf("=");
    if (eq < 0) {
      st.diagnostics.push(
        unsupported(
          at,
          `\\includegraphics[${text}]`,
          "only the width=, height= and scale= keys are implemented; graphicx's keyless options are out of scope",
        ),
      );
      continue;
    }
    const key = text.slice(0, eq).trim();
    const value = text.slice(eq + 1).trim();
    if (key === "width" || key === "height") {
      const length = parseDocumentLength(value);
      if (length === null) {
        st.diagnostics.push(
          error(
            "syntax",
            at,
            `\\includegraphics's ${key}=${value} is not a length this engine understands; use a unit (pt, bp, in, cm, mm, pc, em, ex) or a multiple of \\textwidth`,
            "\\includegraphics",
          ),
        );
        continue;
      }
      if (key === "width") sizing.width = length;
      else sizing.height = length;
      continue;
    }
    if (key === "scale") {
      const factor = Number(value);
      if (!Number.isFinite(factor) || factor <= 0) {
        st.diagnostics.push(
          error("syntax", at, `\\includegraphics's scale=${value} is not a positive number`, "\\includegraphics"),
        );
        continue;
      }
      sizing.scale = factor;
      continue;
    }
    st.diagnostics.push(
      unsupported(at, `\\includegraphics[${key}=...]`, "only the width=, height= and scale= keys are implemented"),
    );
  }
  if (sizing.scale !== null && (sizing.width !== null || sizing.height !== null)) {
    st.diagnostics.push(
      warning(
        "syntax",
        at,
        "\\includegraphics was given scale= as well as width= or height=; the explicit size wins and scale= is ignored",
        "\\includegraphics",
      ),
    );
  }
  return sizing;
}

function keyValueText(nodes: readonly LatexNode[]): string {
  let out = "";
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        out += node.value;
        break;
      case "whitespace":
        out += " ";
        break;
      case "escaped":
        out += node.char;
        break;
      case "command":
        out += `\\${node.name}`;
        break;
      case "group":
        out += `{${keyValueText(node.body)}}`;
        break;
      default:
        break;
    }
  }
  return out;
}

const LENGTH_REGISTERS: Readonly<Record<string, LengthRegister>> = {
  textwidth: "textwidth",
  linewidth: "linewidth",
  columnwidth: "columnwidth",
  textheight: "textheight",
  paperwidth: "paperwidth",
  paperheight: "paperheight",
};

function parseDocumentLength(text: string): DocumentLength | null {
  const trimmed = text.trim();
  const relative = /^([+-]?(?:\d+\.?\d*|\.\d+)?)\s*\\([A-Za-z]+)$/.exec(trimmed);
  if (relative !== null) {
    const register = LENGTH_REGISTERS[relative[2] ?? ""];
    if (register === undefined) return null;
    const written = relative[1] ?? "";
    const factor = written === "" || written === "+" ? 1 : written === "-" ? -1 : Number(written);
    if (!Number.isFinite(factor)) return null;
    return { kind: "relative", factor, of: register };
  }
  const absolute = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(pt|bp|in|cm|mm|pc|em|ex|sp)?$/.exec(trimmed);
  if (absolute === null) return null;
  const value = Number(absolute[1]);
  if (!Number.isFinite(value)) return null;
  const unit = absolute[2] ?? "pt";
  if (unit === "em" || unit === "ex") return { kind: "font", value, unit };
  return { kind: "points", value: value * (ABSOLUTE_UNITS[unit] ?? 1) };
}

const ABSOLUTE_UNITS: Readonly<Record<string, number>> = {
  pt: 1,
  bp: 1,
  in: 72,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
  pc: 12,
  sp: 1 / 65536,
};

function applyTabular(env: EnvironmentNode, sink: Sink, st: BuildState, depth: number): void {
  const at = env.loc.start;
  if (env.args.some((a) => a.bracket === "[")) {
    st.diagnostics.push(
      unsupported(
        at,
        `${env.name}[...]`,
        "aligning a tabular's top or bottom row with the surrounding line is not implemented",
      ),
    );
  }
  const specArg = env.args.find((a) => a.bracket === "{");
  let spec: TableColumnSpec = { columns: [], rulesAfter: 0 };
  if (specArg === undefined) {
    st.diagnostics.push(
      error("syntax", at, `\`${env.name}\` needs a column specification, e.g. \\begin{${env.name}}{lcr}`, env.name),
    );
  } else {
    spec = readColumnSpec(specArg.content, at, env.name, st);
    if (spec.columns.length === 0) {
      st.diagnostics.push(error("syntax", at, `\`${env.name}\`'s column specification declares no columns`, env.name));
    }
  }
  const { rows, rulesBelow } = readTableBody(env, spec, st, depth);
  pushBlock(sink, { kind: "table", construct: env.name, spec, rows, rulesBelow, loc: at });
}

type SpecToken = { kind: "char"; text: string } | { kind: "group"; text: string };

function specTokens(nodes: readonly LatexNode[]): SpecToken[] {
  const out: SpecToken[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        for (const char of node.value) out.push({ kind: "char", text: char });
        break;
      case "whitespace":
        out.push({ kind: "char", text: " " });
        break;
      case "escaped":
        out.push({ kind: "char", text: node.char });
        break;
      case "group":
        out.push({ kind: "group", text: plainText(node.body) });
        break;
      case "command":
        out.push({ kind: "char", text: `\\${node.name}` });
        break;
      default:
        break;
    }
  }
  return out;
}

function readColumnSpec(
  nodes: readonly LatexNode[],
  at: SourceRef,
  construct: string,
  st: BuildState,
): TableColumnSpec {
  const columns: TableColumn[] = [];
  const tokens = specTokens(nodes);
  let rules = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined) continue;
    if (token.kind === "group") {
      st.diagnostics.push(
        error(
          "syntax",
          at,
          `a \`{...}\` in a column specification only follows \`p\`; \`{${token.text}}\` follows nothing`,
          construct,
        ),
      );
      continue;
    }
    const text = token.text;
    if (text === " " || text === "\t" || text === "\n") continue;
    if (text === "|") {
      rules += 1;
      continue;
    }
    if (text === "l" || text === "c" || text === "r") {
      columns.push({
        align: text === "l" ? "left" : text === "c" ? "center" : "right",
        width: null,
        rulesBefore: rules,
      });
      rules = 0;
      continue;
    }
    if (text === "p") {
      const next = tokens[i + 1];
      if (next === undefined || next.kind !== "group") {
        st.diagnostics.push(error("syntax", at, "a `p` column needs a width, e.g. `p{3cm}`", construct));
        continue;
      }
      i += 1;
      const width = parseDocumentLength(next.text);
      if (width === null) {
        st.diagnostics.push(
          error("syntax", at, `\`p{${next.text}}\` is not a column width this engine understands`, construct),
        );
        continue;
      }
      columns.push({ align: "paragraph", width, rulesBefore: rules });
      rules = 0;
      continue;
    }
    const packageColumn = ARRAY_PACKAGE_COLUMNS[text];
    if (packageColumn !== undefined) {
      st.diagnostics.push(unsupported(at, `${construct} column \`${text}\``, packageColumn));
      if (tokens[i + 1]?.kind === "group") i += 1;
      continue;
    }
    st.diagnostics.push(
      error(
        "syntax",
        at,
        `\`${text}\` is not a column type this engine understands; use l, c, r or p{width}`,
        construct,
      ),
    );
  }
  return { columns, rulesAfter: rules };
}

const ARRAY_PACKAGE_COLUMNS: Readonly<Record<string, string>> = {
  m: "the array package's m{width} (vertically centred) column is out of scope; use p{width}",
  b: "the array package's b{width} (bottom-aligned) column is out of scope; use p{width}",
  X: "tabularx's X column is out of scope; give the column an explicit p{width}",
  "@": "the @{...} inter-column material of a column specification is not implemented",
  "!": "the array package's !{...} inter-column material is not implemented",
  ">": "the array package's >{...} cell prefix is not implemented",
  "<": "the array package's <{...} cell suffix is not implemented",
  "*": "the *{n}{cols} repetition of a column specification is not implemented; write the columns out",
};

interface TableBody {
  rows: TableRow[];
  rulesBelow: TableRule[];
}

function readTableBody(env: EnvironmentNode, spec: TableColumnSpec, st: BuildState, depth: number): TableBody {
  const rows: TableRow[] = [];
  let pendingRules: TableRule[] = [];
  let cells: TableCell[] = [];
  let cellNodes: LatexNode[] = [];
  let override: { span: number; column: TableColumn | null; rulesAfter: number } | null = null;
  let rowLoc: SourceRef = env.loc.start;
  let cellLoc: SourceRef = env.loc.start;

  const atRowStart = (): boolean => cells.length === 0 && cellNodes.length === 0 && override === null;

  const note = (at: SourceRef): void => {
    if (atRowStart()) rowLoc = at;
    if (cellNodes.length === 0) cellLoc = at;
  };

  const endCell = (): void => {
    cells.push({
      content: walkInlines(cellNodes, st, DEFAULT_TEXT_STYLE, `a \`${env.name}\` cell`, depth + 1),
      span: override?.span ?? 1,
      override: override?.column ?? null,
      overrideRulesAfter: override?.rulesAfter ?? 0,
      loc: cellLoc,
    });
    cellNodes = [];
    override = null;
  };

  const endRow = (final: boolean): void => {
    endCell();
    const first = cells[0];
    const empty = cells.length === 1 && first !== undefined && first.content.length === 0 && first.span === 1;
    if (final && empty) {
      cells = [];
      return;
    }
    const used = cells.reduce((total, cell) => total + cell.span, 0);
    if (spec.columns.length > 0 && used > spec.columns.length) {
      st.diagnostics.push(
        error(
          "syntax",
          rowLoc,
          `this \`${env.name}\` row has ${used} cells but the column specification declares ${spec.columns.length}`,
          env.name,
        ),
      );
    }
    rows.push({ cells, rulesAbove: pendingRules, loc: rowLoc });
    pendingRules = [];
    cells = [];
  };

  for (let i = 0; i < env.body.length; i++) {
    if (!spend(st.budget)) {
      reportStop(st, env.body[i]?.loc.start);
      break;
    }
    const node = env.body[i];
    if (node === undefined) continue;
    if (node.type === "text" && node.value.includes("&")) {
      const parts = node.value.split("&");
      for (let p = 0; p < parts.length; p++) {
        if (p > 0) endCell();
        const value = parts[p];
        if (value === undefined || value.length === 0) continue;
        note(node.loc.start);
        cellNodes.push({ ...node, value });
      }
      continue;
    }
    if (node.type === "command") {
      if (node.name === "\\" || node.name === "tabularnewline") {
        if (node.args.some((a) => a.bracket === "[")) {
          st.diagnostics.push(
            unsupported(node.loc.start, "\\\\[...]", "extra vertical space between table rows is not implemented"),
          );
        }
        endRow(i === lastContentIndex(env.body));
        continue;
      }
      if (node.name === "hline") {
        if (!atRowStart()) {
          st.diagnostics.push(
            error(
              "syntax",
              node.loc.start,
              "\\hline may only appear at the start of a row, before any cell content",
              "\\hline",
            ),
          );
          continue;
        }
        pendingRules.push({ from: null, to: null, loc: node.loc.start });
        continue;
      }
      if (node.name === "cline") {
        const consumed = readCline(env, node, i, spec, st);
        if (consumed.rule !== null) {
          if (!atRowStart()) {
            st.diagnostics.push(
              error(
                "syntax",
                node.loc.start,
                "\\cline may only appear at the start of a row, before any cell content",
                "\\cline",
              ),
            );
          } else {
            pendingRules.push(consumed.rule);
          }
        }
        i += consumed.skip;
        continue;
      }
      if (node.name === "multicolumn") {
        const spanning = readMulticolumn(node, st);
        if (spanning === null) continue;
        if (cellNodes.some((n) => n.type !== "whitespace" && n.type !== "comment")) {
          st.diagnostics.push(
            error("syntax", node.loc.start, "\\multicolumn must be the first thing in its cell", "\\multicolumn"),
          );
          continue;
        }
        note(node.loc.start);
        override = { span: spanning.span, column: spanning.column, rulesAfter: spanning.rulesAfter };
        cellNodes = [...spanning.content];
        continue;
      }
    }
    if (node.type === "whitespace" && cellNodes.length === 0 && override === null) {
      continue;
    }
    note(node.loc.start);
    cellNodes.push(node);
  }
  endRow(true);

  return { rows, rulesBelow: pendingRules };
}

function lastContentIndex(nodes: readonly LatexNode[]): number {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const type = nodes[i]?.type;
    if (type !== undefined && type !== "whitespace" && type !== "comment" && type !== "parbreak") return i;
  }
  return -1;
}

function readCline(
  env: EnvironmentNode,
  cmd: CommandNode,
  index: number,
  spec: TableColumnSpec,
  st: BuildState,
): { rule: TableRule | null; skip: number } {
  const at = cmd.loc.start;
  const own = cmd.args.find((a) => a.bracket === "{");
  const sibling = own === undefined ? env.body[index + 1] : undefined;
  const text =
    own !== undefined
      ? plainText(own.content)
      : sibling !== undefined && sibling.type === "group"
        ? plainText(sibling.body)
        : null;
  const skip = own === undefined && text !== null ? 1 : 0;
  if (text === null) {
    st.diagnostics.push(error("syntax", at, "\\cline needs a column range, e.g. \\cline{2-3}", "\\cline"));
    return { rule: null, skip };
  }
  const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(text);
  if (match === null) {
    st.diagnostics.push(error("syntax", at, `\\cline{${text.trim()}} is not a column range like 2-3`, "\\cline"));
    return { rule: null, skip };
  }
  const from = Number(match[1]);
  const to = Number(match[2]);
  const columns = spec.columns.length;
  if (from < 1 || to < from || (columns > 0 && to > columns)) {
    st.diagnostics.push(
      error("syntax", at, `\\cline{${from}-${to}} is outside this \`${env.name}\`'s ${columns} columns`, "\\cline"),
    );
    return { rule: null, skip };
  }
  return { rule: { from, to, loc: at }, skip };
}

interface SpanningCell {
  span: number;
  /** `\multicolumn`'s own one-column spec, which overrides the table's here. */
  column: TableColumn | null;
  rulesAfter: number;
  content: readonly LatexNode[];
}

function readMulticolumn(cmd: CommandNode, st: BuildState): SpanningCell | null {
  const at = cmd.loc.start;
  const args = cmd.args.filter((a) => a.bracket === "{");
  const [spanArg, specArg, contentArg] = args;
  if (spanArg === undefined || specArg === undefined || contentArg === undefined) {
    st.diagnostics.push(
      error(
        "syntax",
        at,
        "\\multicolumn needs three arguments: \\multicolumn{columns}{alignment}{content}",
        "\\multicolumn",
      ),
    );
    return null;
  }
  const span = Number(plainText(spanArg.content).trim());
  if (!Number.isInteger(span) || span < 1) {
    st.diagnostics.push(
      error("syntax", at, "\\multicolumn's first argument must be a whole number of columns", "\\multicolumn"),
    );
    return null;
  }
  const spec = readColumnSpec(specArg.content, at, "\\multicolumn", st);
  if (spec.columns.length !== 1) {
    st.diagnostics.push(
      error(
        "syntax",
        at,
        `\\multicolumn's alignment argument must name exactly one column, not ${spec.columns.length}`,
        "\\multicolumn",
      ),
    );
  }
  return { span, column: spec.columns[0] ?? null, rulesAfter: spec.rulesAfter, content: contentArg.content };
}

const CITATION_STYLES: Readonly<Record<"cite" | "citep" | "citet" | "nocite", CitationStyle>> = {
  cite: "plain",
  citep: "parenthetical",
  citet: "textual",
  nocite: "silent",
};

function applyCitation(id: "cite" | "citep" | "citet" | "nocite", cmd: CommandNode, sink: Sink, st: BuildState): void {
  const at = cmd.loc.start;
  const arg = mandatoryArgument(cmd);
  const keys = (arg === null ? "" : plainText(arg.content))
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
  if (keys.length === 0) {
    st.diagnostics.push(error("syntax", at, `\\${cmd.name} needs at least one citation key`, `\\${cmd.name}`));
  }
  const citation: CitationInline = {
    kind: "citation",
    style: CITATION_STYLES[id],
    construct: `\\${cmd.name}`,
    keys,
    text: id === "nocite" ? "" : UNRESOLVED_CITATION,
    textStyle: cloneStyle(sink.style),
    loc: at,
  };
  st.citations.push(citation);
  if (id !== "nocite") emit(sink, citation);
}

function adoptSiblingGroup(
  nodes: readonly LatexNode[],
  index: number,
  st: BuildState,
): { cmd: CommandNode; consumed: number } | null {
  const node = nodes[index];
  if (node === undefined || node.type !== "command") return null;
  if (node.name === "caption") return adoptStarredCaption(nodes, index, st);
  if (!CITATION_ADOPTS_SIBLING.has(node.name)) return null;
  if (node.args.some((a) => a.bracket === "{")) return null;

  let at = index + 1;
  let notes = 0;
  for (;;) {
    const close = closingBracket(nodes, at);
    if (close === null) break;
    notes += 1;
    at = close + 1;
  }
  const group = nodes[at];
  if (group === undefined || group.type !== "group") return null;
  if (notes > 0) {
    st.diagnostics.push(
      unsupported(
        node.loc.start,
        `\\${node.name}[...]`,
        "natbib's optional before/after citation notes are not implemented; they are dropped rather than set as text",
      ),
    );
  }
  const adopted: CommandNode = {
    ...node,
    args: [...node.args, { bracket: "{", content: group.body, loc: group.loc }],
  };
  return { cmd: adopted, consumed: at - index };
}

const CITATION_ADOPTS_SIBLING: ReadonlySet<string> = new Set(["citep", "citet", "nocite"]);

function adoptStarredCaption(
  nodes: readonly LatexNode[],
  index: number,
  st: BuildState,
): { cmd: CommandNode; consumed: number } | null {
  const node = nodes[index] as CommandNode;
  const arg = mandatoryArgument(node);
  if (arg === null || plainText(arg.content).trim() !== "*") return null;
  st.diagnostics.push(
    unsupported(
      node.loc.start,
      "\\caption*",
      "the unnumbered \\caption* form is not implemented; this caption is numbered like any other",
    ),
  );
  const group = nodes[index + 1];
  const body = group !== undefined && group.type === "group" ? group.body : [];
  return {
    cmd: { ...node, args: node.args.map((a) => (a === arg ? { ...a, content: body } : a)) },
    consumed: body.length > 0 || (group !== undefined && group.type === "group") ? 1 : 0,
  };
}

function closingBracket(nodes: readonly LatexNode[], from: number): number | null {
  const first = nodes[from];
  if (first === undefined || first.type !== "text" || !first.value.startsWith("[")) return null;
  const LIMIT = 32;
  for (let i = from; i < nodes.length && i - from < LIMIT; i++) {
    const node = nodes[i];
    if (node?.type === "text" && node.value.includes("]")) return i;
  }
  return null;
}

function applyBibliographyCommand(cmd: CommandNode, sink: Sink, st: BuildState): void {
  const at = cmd.loc.start;
  const arg = mandatoryArgument(cmd);
  const bibFiles = (arg === null ? "" : plainText(arg.content))
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  if (bibFiles.length === 0) {
    st.diagnostics.push(error("syntax", at, "\\bibliography needs at least one .bib file name", "\\bibliography"));
  }
  const block: BibliographyBlock = {
    kind: "bibliography",
    construct: "\\bibliography",
    source: "bibfile",
    bibFiles,
    style: st.bibliographyStyle,
    widestLabel: null,
    entries: [],
    content: [],
    loc: at,
  };
  st.bibliographies.push(block);
  pushBlock(sink, block);
}

function applyThebibliography(env: EnvironmentNode, sink: Sink, st: BuildState, depth: number): void {
  const at = env.loc.start;
  const widestArg = env.args.find((a) => a.bracket === "{");
  const widestLabel = widestArg === undefined ? "" : plainText(widestArg.content).trim();
  if (widestLabel.length === 0) {
    st.diagnostics.push(
      error("syntax", at, `\`${env.name}\` needs its widest-label argument, e.g. \\begin{${env.name}}{9}`, env.name),
    );
  }
  const entries: BibItem[] = [];
  for (const node of env.body) {
    if (!spend(st.budget)) {
      reportStop(st, node.loc.start);
      break;
    }
    if (node.type === "whitespace" || node.type === "parbreak" || node.type === "comment") continue;
    if (node.type === "command" && node.name === "bibitem") {
      entries.push(buildBibItem(node, st, depth + 1));
      continue;
    }
    st.diagnostics.push(
      error("syntax", node.loc.start, `content in \`${env.name}\` before the first \\bibitem`, env.name),
    );
  }
  if (entries.length === 0) {
    st.diagnostics.push(warning("syntax", at, `\`${env.name}\` has no \\bibitem`, env.name));
  }
  const block: BibliographyBlock = {
    kind: "bibliography",
    construct: env.name,
    source: "thebibliography",
    bibFiles: [],
    style: st.bibliographyStyle,
    widestLabel: widestLabel.length === 0 ? null : widestLabel,
    entries,
    content: [],
    loc: at,
  };
  st.bibliographies.push(block);
  pushBlock(sink, block);
}

function buildBibItem(cmd: CommandNode, st: BuildState, depth: number): BibItem {
  const at = cmd.loc.start;
  const braced = cmd.args.filter((a) => a.bracket === "{");
  const key = plainText(braced[0]?.content ?? []).trim();
  if (key.length === 0) {
    st.diagnostics.push(error("syntax", at, "\\bibitem needs a citation key", "\\bibitem"));
  }
  const optional = cmd.args.find((a) => a.bracket === "[");
  const last = cmd.args.length > 0 ? cmd.args[cmd.args.length - 1] : undefined;
  const bodyNodes = last !== undefined && last.bracket === null ? last.content : [];
  return {
    key,
    label:
      optional === undefined ? null : walkInlines(optional.content, st, DEFAULT_TEXT_STYLE, "\\bibitem[...]", depth),
    content: walkBlocks(bodyNodes, st, DEFAULT_TEXT_STYLE, depth),
    loc: at,
  };
}

function boldStyle(): TextStyle {
  return { font: { ...DEFAULT_TEXT_STYLE.font, weight: "bold" }, underline: false };
}

const MATH_ONLY_DETAIL =
  "this is a math-mode construct and is implemented there; outside math ($...$, \\(...\\), \\[...\\] or a display environment) there is nothing for it to set";

function applyMath(node: MathNode, sink: Sink, st: BuildState, depth: number): void {
  const at = node.loc.start;
  if (depth > MAX_NESTING) {
    reportStop(st, at, `source nesting is deeper than ${MAX_NESTING} levels`);
    return;
  }
  const construct = node.display ? "\\[...\\]" : "$...$";
  gateMathContent(node.body, st, construct);
  if (node.display) {
    buildDisplay(node.body, "bracket", construct, null, at, sink, st);
    return;
  }
  emit(sink, {
    kind: "math",
    source: printMath(node.body),
    construct,
    display: false,
    style: cloneStyle(sink.style),
    loc: at,
  });
}

function applyDisplayMath(
  env: EnvironmentNode,
  variant: DisplayMathVariant,
  sink: Sink,
  st: BuildState,
  depth: number,
): void {
  const at = env.loc.start;
  if (depth > MAX_NESTING) {
    reportStop(st, at, `source nesting is deeper than ${MAX_NESTING} levels`);
    return;
  }
  gateMathContent(env.body, st, env.name);
  if (env.args.some((a) => a.bracket === "[")) {
    st.diagnostics.push(
      unsupported(at, env.name, "no display-math environment on brief 40's In list takes an optional argument"),
    );
  }
  buildDisplay(env.body, variant, env.name, env.name, at, sink, st);
}

function buildDisplay(
  body: readonly LatexNode[],
  variant: DisplayMathVariant,
  construct: string,
  wrapper: string | null,
  at: SourceRef,
  sink: Sink,
  st: BuildState,
): void {
  const numbered = isNumberedDisplay(variant);
  const rawLines = isMultiLineDisplay(variant) ? splitDisplayLines(body, at) : [{ nodes: body, loc: at }];
  const lines: MathLine[] = [];
  const markers: string[] = [];
  for (const raw of rawLines) {
    const suppressed = raw.nodes.some((n) => n.type === "command" && (n.name === "nonumber" || n.name === "notag"));
    const lineNumbered = numbered && !suppressed;
    let number: string | null = null;
    let marker: string | null = null;
    if (lineNumbered) {
      step(st.counters, "equation");
      number = formatEquationNumber(st.counters);
      marker = equationMarker(st.equations);
      st.equations += 1;
      markers.push(marker);
      st.currentLabel = number;
      st.currentLabelKind = "equation";
    }
    collectMathLabels(raw.nodes, st, marker, construct);
    lines.push({ source: printMath(raw.nodes), number, marker, loc: raw.loc });
  }
  const inner = printMath(body);
  const source = wrapper === null ? inner : `\\begin{${wrapper}}${inner}\\end{${wrapper}}`;
  for (const marker of markers) pushBlock(sink, { kind: "marker", name: marker, loc: at });
  pushBlock(sink, {
    kind: "displaymath",
    variant,
    construct,
    source,
    display: true,
    numbered,
    lines,
    loc: at,
  });
  if (numbered) {
    st.currentLabel = null;
    st.currentLabelKind = "document";
  }
}

interface DisplayLine {
  nodes: LatexNode[];
  loc: SourceRef;
}

function splitDisplayLines(body: readonly LatexNode[], at: SourceRef): DisplayLine[] {
  const lines: DisplayLine[] = [];
  let current: LatexNode[] = [];
  let loc = at;
  for (const node of body) {
    if (node.type === "command" && node.name === "\\") {
      lines.push({ nodes: current, loc });
      current = [];
      loc = node.loc.end;
      continue;
    }
    if (current.length === 0 && node.type !== "whitespace" && node.type !== "parbreak") loc = node.loc.start;
    current.push(node);
  }
  if (current.some((n) => n.type !== "whitespace" && n.type !== "parbreak" && n.type !== "comment")) {
    lines.push({ nodes: current, loc });
  }
  return lines.length > 0 ? lines : [{ nodes: [], loc: at }];
}

function collectMathLabels(
  nodes: readonly LatexNode[],
  st: BuildState,
  marker: string | null,
  construct: string,
): void {
  for (const node of nodes) {
    if (node.type === "group") {
      collectMathLabels(node.body, st, marker, construct);
      continue;
    }
    if (node.type !== "command" || node.name !== "label") continue;
    const at = node.loc.start;
    const arg = mandatoryArgument(node);
    const key = arg === null ? "" : plainText(arg.content).trim();
    if (key.length === 0) {
      st.diagnostics.push(error("syntax", at, "\\label needs a non-empty key", "\\label"));
      continue;
    }
    if (st.labels.has(key)) {
      st.diagnostics.push(
        error("duplicate-label", at, `\\label{${key}} was already defined; the first definition wins`, "\\label"),
      );
      continue;
    }
    if (marker === null) {
      st.diagnostics.push(
        warning(
          "undefined-reference",
          at,
          `\\label{${key}} is inside ${construct}, which is not numbered, so \\ref{${key}} has no number to print`,
          "\\label",
        ),
      );
      st.labels.set(key, { key, text: UNRESOLVED_REFERENCE, marker: labelMarker(key), loc: at });
      continue;
    }
    st.labels.set(key, { key, text: st.currentLabel ?? UNRESOLVED_REFERENCE, marker, loc: at });
  }
}

function gateMathContent(nodes: readonly LatexNode[], st: BuildState, construct: string): void {
  for (const node of nodes) {
    if (!spend(st.budget)) return;
    switch (node.type) {
      case "command": {
        const detail = DECLINED_MATH_COMMANDS[node.name];
        if (detail !== undefined) st.diagnostics.push(unsupported(node.loc.start, `\\${node.name}`, detail));
        for (const arg of node.args) gateMathContent(arg.content, st, construct);
        break;
      }
      case "environment": {
        const detail = DECLINED_MATH_ENVIRONMENTS[node.name];
        if (detail !== undefined) st.diagnostics.push(unsupported(node.loc.start, node.name, detail));
        for (const arg of node.args) gateMathContent(arg.content, st, construct);
        gateMathContent(node.body, st, construct);
        break;
      }
      case "group":
        gateMathContent(node.body, st, construct);
        break;
      case "math":
        gateMathContent(node.body, st, construct);
        break;
      case "unknown":
        st.diagnostics.push(
          unsupported(
            node.loc.start,
            construct,
            `a ${node.originalType} construct inside math has no meaning to hand a math renderer`,
          ),
        );
        break;
      default:
        break;
    }
  }
}

const MATH_ACTIVE_CHARS: ReadonlySet<string> = new Set(["^", "_"]);

function printMath(nodes: readonly LatexNode[]): string {
  let out = "";
  const append = (text: string): void => {
    if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(text)) out += " ";
    out += text;
  };
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        append(node.value);
        break;
      case "whitespace":
        out += " ";
        break;
      case "parbreak":
        out += " ";
        break;
      case "comment":
        break;
      case "escaped":
        append(`\\${node.char}`);
        break;
      case "group":
        append(`{${printMath(node.body)}}`);
        break;
      case "math":
        append(node.display ? `\\[${printMath(node.body)}\\]` : `$${printMath(node.body)}$`);
        break;
      case "environment":
        append(`\\begin{${node.name}}${printMathArgs(node.args)}${printMath(node.body)}\\end{${node.name}}`);
        break;
      case "command": {
        if (node.name === "label" || node.name === "nonumber" || node.name === "notag") break;
        append(MATH_ACTIVE_CHARS.has(node.name) ? node.name : `\\${node.name}`);
        out += printMathArgs(node.args);
        break;
      }
      case "unknown":
        append(node.raw);
        break;
    }
  }
  return out;
}

function printMathArgs(args: readonly Argument[]): string {
  let out = "";
  for (const arg of args) {
    if (arg.bracket === "{") out += `{${printMath(arg.content)}}`;
    else if (arg.bracket === "[") out += `[${printMath(arg.content)}]`;
    else out += printMath(arg.content);
  }
  return out;
}

/**
 * Read `\documentclass` and `\usepackage` from the preamble. Everything else
 * there is walked as ordinary content so that `\title` and friends are seen —
 * anything that produces *typeset* material in the preamble is a mistake, and
 * `walkBlocks` reports it as one on the way past.
 */
export function readPreamble(nodes: readonly LatexNode[], st: BuildState): LatexNode[] {
  const rest: LatexNode[] = [];
  for (const node of nodes) {
    if (!spend(st.budget)) {
      reportStop(st, node.loc.start);
      break;
    }
    if (node.type !== "command") {
      rest.push(node);
      continue;
    }
    if (node.name === "documentclass") {
      readDocumentClass(node, st);
      continue;
    }
    if (node.name === "usepackage" || node.name === "RequirePackage") {
      readPackage(node, st);
      continue;
    }
    rest.push(node);
  }
  return rest;
}

function readDocumentClass(cmd: CommandNode, st: BuildState): void {
  const at = cmd.loc.start;
  const arg = mandatoryArgument(cmd);
  const name = arg === null ? "" : plainText(arg.content).trim();
  const options = cmd.args.find((a) => a.bracket === "[");
  st.classOptions = options === undefined ? "" : plainText(options.content).trim();
  st.classLoc = at;
  if (st.documentClass !== null) {
    st.diagnostics.push(error("syntax", at, "a document has only one \\documentclass", "\\documentclass"));
    return;
  }
  st.documentClass = name;
  if (name !== "article") {
    st.diagnostics.push(unsupported(at, `\\documentclass{${name}}`, "only the article class is implemented"));
  }
}

function readPackage(cmd: CommandNode, st: BuildState): void {
  const at = cmd.loc.start;
  const arg = mandatoryArgument(cmd);
  if (arg === null) {
    st.diagnostics.push(error("syntax", at, "\\usepackage needs a package name", "\\usepackage"));
    return;
  }
  const optionsArg = cmd.args.find((a) => a.bracket === "[");
  const options = optionsArg === undefined ? "" : plainText(optionsArg.content).trim();
  for (const raw of plainText(arg.content).split(",")) {
    const name = raw.trim();
    if (name.length === 0) continue;
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_PACKAGES, name)) {
      st.diagnostics.push(
        unsupported(
          at,
          `\\usepackage{${name}}`,
          "the engine implements no .sty files; only geometry, inputenc, fontenc, lmodern and textcomp are accepted",
        ),
      );
      continue;
    }
    const noop = ALLOWED_PACKAGES[name];
    if (noop !== null && noop !== undefined) {
      st.diagnostics.push(
        info("unsupported", at, `\\usepackage{${name}} has no effect — ${noop}`, `\\usepackage{${name}}`),
      );
    }
    st.packages.push({ name, options, loc: at });
  }
}

function mandatoryArgument(cmd: CommandNode): Argument | null {
  for (let i = cmd.args.length - 1; i >= 0; i--) {
    const arg = cmd.args[i];
    if (arg?.bracket === "{") return arg;
  }
  return null;
}

function isStarred(cmd: CommandNode): boolean {
  const first = cmd.args[0];
  if (first === undefined || first.bracket !== null) return false;
  return first.content.length === 1 && first.content[0]?.type === "text" && first.content[0].value === "*";
}

/** Flatten a node list to the characters it contributes — keys, class names, verbatim. */
export function plainText(nodes: readonly LatexNode[]): string {
  let out = "";
  for (const node of mergeAdjacentText(nodes)) {
    switch (node.type) {
      case "text":
        out += node.value;
        break;
      case "whitespace":
        out += " ";
        break;
      case "escaped":
        out += node.char;
        break;
      case "parbreak":
        out += "\n";
        break;
      case "group":
        out += plainText(node.body);
        break;
      default:
        break;
    }
  }
  return out;
}

function reportStop(st: BuildState, at: SourceRef | undefined, detail?: string): void {
  if (st.budget.reported) return;
  st.budget.reported = true;
  const where = at ?? wholeFile(st.file);
  if (st.budget.cancelled) {
    st.diagnostics.push(error("budget-exceeded", where, "compilation was cancelled"));
    return;
  }
  const base = `building the document ran out of steps after ${st.budget.spent}`;
  st.diagnostics.push(error("budget-exceeded", where, detail ? `${base} — ${detail}` : base));
}
