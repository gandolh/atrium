import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import { error, warning } from "../diagnostics.ts";
import type { FontProvider } from "../font/handle.ts";
import { DEFAULT_TEXT_STYLE } from "../doc/model.ts";
import type {
  AbstractBlock,
  BibliographyBlock,
  Block,
  DisplayMathBlock,
  FloatBlock,
  FloatClass,
  FloatListEntry,
  FontSelection,
  FootnoteInline,
  HeadingBlock,
  ImageInline,
  Inline,
  LatexDocument,
  ListBlock,
  ListItem,
  MathInline,
  ParagraphBlock,
  TableBlock,
  TextStyle,
  TitleBlock,
  TocEntry,
  VerbatimBlock,
} from "../doc/model.ts";
import type { ImageContext, ImageFiles } from "../image/index.ts";
import { placeImage } from "../image/index.ts";
import type { MathRenderer } from "../math/index.ts";
import type { DisplayMathContext, MathContext } from "./math.ts";
import { ABOVE_DISPLAY_SKIP, BELOW_DISPLAY_SKIP, setDisplayMath, setMathRun } from "./math.ts";
import type { FloatContext, PreparedFloat } from "./float.ts";
import { prepareFloat } from "./float.ts";
import type { TableContext } from "./table.ts";
import { setTable } from "./table.ts";
import type { Budget } from "../macro/budget.ts";
import { spend } from "../macro/budget.ts";
import type { FontSize, PageDesign } from "./design.ts";
import {
  HEADING_DESIGN,
  itemizeLabel,
  listSpacing,
  parseDimension,
  tocIndent,
  TOC_PAGE_NUMBER_WIDTH_EM,
} from "./design.ts";
import { hpack, measure as measureNodes } from "./glue.ts";
import type { Shaper, TextFace } from "./hlist.ts";
import { fontSpacing, paragraphIndent, shapeRun, spaceGlue, textToHList } from "./hlist.ts";
import type { LineBreakParams } from "./linebreak.ts";
import { breakParagraph } from "./linebreak.ts";
import type { HBox, HList, HNode, VBox, VList, VNode } from "./model.ts";
import { EJECT_PENALTY, INFINITE_PENALTY, glue, kern, penalty } from "./model.ts";

/**
 * Vertical-list assembly: a document model in, a single tall column out.
 *
 * This is where LaTeX's *page design* is applied — sizes, indents, the space
 * above a section, the bullet in front of an `itemize` item. Chunk 6 stopped at
 * meaning on purpose; every number used here comes from `design.ts`, which
 * cites the `article.cls`/`size10.clo` definition it was copied from.
 *
 * The output is one continuous `VList`, not pages: boxes (set lines), glue
 * (interline and inter-block space), penalties (where a break is welcome or
 * forbidden) and markers (where a `\label` or a footnote mark landed).
 * `page.ts` cuts it into pages afterwards, which is the same separation TeX
 * makes between the main vertical list and the page builder — and the reason
 * footnotes can be attached to the *line* that references them and still end up
 * at the foot of whatever page that line reaches.
 *
 * **Nothing here mutates the document model.** It is laid out more than once
 * (see `compile.ts`'s two-pass cycle) and the second pass must read exactly
 * what the first did, apart from the `\pageref` texts the cycle deliberately
 * rewrote.
 */

/** A footnote's material, laid out and waiting for a page to land on. */
export interface PreparedFootnote {
  number: number;
  /** The note's own vertical list, already broken into lines at `\footnotesize`. */
  list: VList;
  /** Natural height of `list`, in points. */
  height: number;
  /** Where the `\footnote` call itself sits, for a diagnostic that names it. */
  loc: SourceRef;
}

export interface LayoutContext {
  design: PageDesign;
  fonts: FontProvider;
  /**
   * One shaper for the whole document — including across layout passes. Line
   * breaking re-measures constantly and the font layer has no cache of its own.
   */
  shaper: Shaper;
  budget: Budget;
  diagnostics: Diagnostic[];
  /** The entrypoint, for diagnostics with no better position. */
  file: string;
  /**
   * `marker name → page`, from the *previous* layout pass. Empty on the first
   * pass, which is why a first-pass table of contents reads `??`.
   */
  pageOf: ReadonlyMap<string, number>;
  /** Footnotes discovered while building, keyed by the marker that carries them. */
  footnotes: Map<string, PreparedFootnote>;
  /**
   * Floats discovered while building, keyed by the marker that rides in the
   * vertical list where the author wrote them — the same mechanism as
   * `footnotes` above, which is why deferring a float needs no new node kind.
   * `layout/page.ts` is what reads this.
   */
  floats: Map<string, PreparedFloat>;
  /**
   * The project's files, for `\includegraphics`. An image is an input like the
   * `.tex` itself (D38): the engine opens nothing, so the bytes have to be
   * handed in. Empty when a caller lays out without them, which every image
   * then reports as a missing file rather than guessing a size.
   */
  files: ImageFiles;
  /**
   * The math renderer, or `null` when the caller supplied none. Injected for
   * the same reason `fonts` is — `createMathRenderer()` is async and the engine
   * is synchronous, and the engine acquires nothing for itself (D38). A
   * math-free document never touches it; a document *with* math and no renderer
   * gets a diagnostic rather than a silently empty page (`layout/math.ts`).
   */
  math: MathRenderer | null;
  /**
   * Math failures already reported once for the whole document — today just the
   * absent renderer, which would otherwise repeat itself per formula. Same
   * mechanism as `missingFaces` and `reportedImages`.
   */
  reportedMath: Set<string>;
  /** Image paths already reported as unusable, so one bad file is one diagnostic. */
  reportedImages: Set<string>;
  /** Faces already reported as missing, so one absent face is one diagnostic. */
  missingFaces: Set<string>;
  /** `font id + codepoint` pairs already reported missing, so one is one diagnostic. */
  missingGlyphs: Set<string>;
}

export function createLayoutContext(
  design: PageDesign,
  fonts: FontProvider,
  shaper: Shaper,
  budget: Budget,
  diagnostics: Diagnostic[],
  file: string,
  pageOf: ReadonlyMap<string, number>,
  files: ImageFiles = {},
  math: MathRenderer | null = null,
): LayoutContext {
  const missingGlyphs = new Set<string>();
  return {
    design,
    fonts,
    shaper: withGlyphCoverageCheck(shaper, file, diagnostics, missingGlyphs),
    budget,
    diagnostics,
    file,
    pageOf,
    footnotes: new Map(),
    floats: new Map(),
    files,
    math,
    reportedMath: new Set(),
    reportedImages: new Set(),
    missingFaces: new Set(),
    missingGlyphs,
  };
}

function withGlyphCoverageCheck(
  shaper: Shaper,
  file: string,
  diagnostics: Diagnostic[],
  reported: Set<string>,
): Shaper {
  return (style, text) => {
    const shaped = shaper(style, text);
    for (const g of shaped.glyphs) {
      if (g.id !== 0) continue;
      const codePoint = text.codePointAt(g.cluster) ?? text.charCodeAt(g.cluster);
      const key = `${style.font.id} ${codePoint}`;
      if (reported.has(key)) continue;
      reported.add(key);
      const char = String.fromCodePoint(codePoint);
      const hex = codePoint.toString(16).toUpperCase().padStart(4, "0");
      diagnostics.push(
        warning(
          "missing-font",
          { file, line: 0 },
          `"${char}" (U+${hex}) has no glyph in ${style.font.id}; it does not appear in the output`,
          char,
        ),
      );
    }
    return shaped;
  };
}

/** The marker emitted beside a footnote's mark; the page builder keys inserts off it. */
export function footnoteMarker(number: number): string {
  return `footnote:${number}`;
}

/**
 * The marker left in the vertical list where a float was written (0-based, in
 * the order the floats were reached). The page builder reads
 * `LayoutContext.floats` under this name to learn what to place and, for `[h]`,
 * where the author wanted it.
 */
export function floatMarker(index: number): string {
  return `float:${index}`;
}

const UNKNOWN_PAGE = "??";

interface Column {
  list: VNode[];
  /** `null` is TeX's `ignore_depth`: no interline glue before the next box. */
  prevDepth: number | null;
  /**
   * Nodes to splice in front of the next box appended. A list item's label
   * arrives this way, because the label belongs beside whatever line the item's
   * content happens to start with — which may be a nested list's first item.
   */
  pendingPrefix: HNode[] | null;
  /**
   * `\@afterindentfalse`: the next paragraph is set flush left.
   *
   * In LaTeX this is a *class* decision, not a document one — `article.cls`
   * writes `\@startsection`'s beforeskip negative, which is the spelling of
   * "do not indent the paragraph after this heading" — so it is applied here
   * rather than in the document model. A list item's first paragraph is flush
   * for the same reason: its label already occupies the indent.
   */
  suppressIndent: boolean;
  design: PageDesign;
}

function newColumn(design: PageDesign): Column {
  return { list: [], prevDepth: null, pendingPrefix: null, suppressIndent: false, design };
}

function pushBox(col: Column, box: HBox | VBox, baselineSkip: number, left: number): void {
  const prefix = col.pendingPrefix;
  col.pendingPrefix = null;

  let placed: HBox | VBox = box;
  if (prefix !== null) {
    placed = hpack([...prefix, box], "natural").box;
  } else if (left !== 0) {
    placed = hpack([kern(left), box], "natural").box;
  }

  if (col.prevDepth !== null) {
    const gap = baselineSkip - col.prevDepth - placed.height;
    col.list.push(gap < col.design.lineSkipLimit ? glue(col.design.lineSkip) : glue(gap));
  }
  col.list.push(placed);
  col.prevDepth = placed.depth;
}

function pushGlue(col: Column, natural: number, stretch = 0, shrink = 0): void {
  if (natural === 0 && stretch === 0 && shrink === 0) return;
  col.list.push(glue(natural, stretch, shrink));
}

function addVspace(col: Column, natural: number, stretch = 0, shrink = 0): void {
  const last = col.list[col.list.length - 1];
  if (last !== undefined && last.kind === "glue") {
    if (last.natural >= natural) return;
    col.list.pop();
  }
  pushGlue(col, natural, stretch, shrink);
}

function pushPenalty(col: Column, value: number): void {
  col.list.push(penalty(value));
}

function resolveFace(ctx: LayoutContext, selection: FontSelection, size: number): TextFace | null {
  const handle = ctx.fonts.get(selection);
  if (handle === undefined) {
    const key = `${selection.family}/${selection.weight}/${selection.slant}`;
    if (!ctx.missingFaces.has(key)) {
      ctx.missingFaces.add(key);
      ctx.diagnostics.push(
        error(
          "missing-font",
          { file: ctx.file, line: 0 },
          `no ${selection.weight} ${selection.slant} ${selection.family} face is available; the text set in it is missing from the output`,
        ),
      );
    }
    return null;
  }
  return { font: handle, size };
}

interface InlineOptions {
  /** Point size for every run in this list. */
  size: number;
  /** Where this material came from, for diagnostics. */
  at: SourceRef;
  /**
   * `false` where a note's text has nowhere to go: inside another footnote
   * (LaTeX does not nest footnotes either — `\footnote` within `\footnote`
   * needs a package such as `bigfoot`), and inside an `\item[...]` label.
   */
  allowFootnotes: boolean;
  /**
   * The construct that refused, phrased to follow "a `\footnote` …" — read
   * only when `allowFootnotes` is false, so the refusal names the real reason
   * instead of assuming one.
   */
  footnotesRefusedIn?: string;
  /** Nodes placed before the first inline — a footnote's mark, a section number. */
  prefix?: HNode[];
}

function inlinesToHList(inlines: readonly Inline[], ctx: LayoutContext, opts: InlineOptions): HList {
  const out: HList = [];
  for (const node of opts.prefix ?? []) out.push(node);

  const run: { style: TextStyle | null; text: string } = { style: null, text: "" };

  const flush = (): void => {
    if (run.style !== null && run.text !== "") {
      appendStyledText(out, run.text, run.style, ctx, opts.size);
    }
    run.text = "";
    run.style = null;
  };
  const append = (text: string, style: TextStyle): void => {
    if (run.style !== null && !sameStyle(run.style, style)) flush();
    run.style = style;
    run.text += text;
  };

  for (const inline of inlines) {
    if (!spend(ctx.budget)) break;
    switch (inline.kind) {
      case "text":
        append(inline.text, inline.style);
        break;
      case "reference":
        append(inline.text, inline.style);
        break;
      case "space": {
        const before = run.style;
        append(" ", before === null ? inline.style : { font: before.font, underline: inline.style.underline });
        break;
      }
      case "tie": {
        flush();
        const face = resolveFace(ctx, inline.style.font, opts.size);
        if (face === null) break;
        out.push(penalty(INFINITE_PENALTY));
        out.push(spaceGlue(fontSpacing(face, ctx.shaper)));
        break;
      }
      case "linebreak":
        flush();
        out.push(glue(0, 1, 0, 1, 0));
        out.push(penalty(EJECT_PENALTY));
        break;
      case "marker":
        flush();
        out.push({ kind: "marker", name: inline.name });
        break;
      case "footnote":
        flush();
        appendFootnote(out, inline, ctx, opts);
        break;
      case "citation":
        if (inline.text !== "") append(inline.text, inline.textStyle);
        break;
      case "image":
        flush();
        appendImage(out, inline, ctx, opts);
        break;
      case "math":
        flush();
        appendMath(out, inline, ctx, opts);
        break;
      default: {
        const unhandled: never = inline;
        throw new Error(`layout: unhandled inline kind ${String((unhandled as { kind: string }).kind)}`);
      }
    }
  }
  flush();
  return out;
}

function appendImage(out: HList, image: ImageInline, ctx: LayoutContext, opts: InlineOptions): void {
  const box = placeImage(image, imageContext(ctx, opts.size, ctx.design.textWidth));
  if (box === null) return;
  out.push(box);
}

function appendMath(out: HList, math: MathInline, ctx: LayoutContext, opts: InlineOptions): void {
  const face = resolveFace(ctx, math.style.font, opts.size);
  if (face === null) return;
  const node = setMathRun(math.source, false, math.loc, math.construct, mathContext(ctx, face));
  if (node === null) return;
  out.push(node);
}

function sameStyle(a: TextStyle, b: TextStyle): boolean {
  return (
    a.underline === b.underline &&
    a.font.family === b.font.family &&
    a.font.weight === b.font.weight &&
    a.font.slant === b.font.slant
  );
}

const RULE_THICKNESS = 0.4;

function appendStyledText(out: HList, text: string, style: TextStyle, ctx: LayoutContext, size: number): void {
  const face = resolveFace(ctx, style.font, size);
  if (face === null) return;
  const nodes = textToHList(text, face, { shaper: ctx.shaper });
  if (!style.underline) {
    for (const node of nodes) out.push(node);
    return;
  }
  const inner = hpack(nodes, "natural").box;
  const drop = 0.12 * size;
  out.push(
    hpack(
      [inner, kern(-inner.width), { kind: "rule", width: inner.width, height: -drop, depth: drop + RULE_THICKNESS }],
      "natural",
    ).box,
  );
}

function appendFootnote(out: HList, note: FootnoteInline, ctx: LayoutContext, opts: InlineOptions): void {
  const name = footnoteMarker(note.number);
  if (opts.allowFootnotes) out.push({ kind: "marker", name });

  const face = resolveFace(ctx, note.style.font, ctx.design.sizes.scriptsize.size);
  if (face !== null) {
    const mark = hpack([shapeRun(face, note.label, ctx.shaper)], "natural").box;
    mark.shift = -SUPERSCRIPT_RAISE * opts.size;
    out.push(mark);
  }

  if (!opts.allowFootnotes) {
    const where = opts.footnotesRefusedIn ?? "in material that cannot carry one";
    ctx.diagnostics.push(
      warning(
        "unsupported",
        note.loc,
        `a \\footnote ${where}: the mark is set where it stands, but this engine does not place the note's text at the foot of any page`,
        "\\footnote",
      ),
    );
    return;
  }
  if (ctx.footnotes.has(name)) return;
  ctx.footnotes.set(name, prepareFootnote(note, ctx));
}

const SUPERSCRIPT_RAISE = 0.35;

interface BlockEnv {
  /** Line width, in points. */
  measure: number;
  /** Displacement of this material from the text body's left edge. */
  left: number;
  /** The body size in force — `\normalsize` outside anything special. */
  size: FontSize;
  /** `\parindent` in force. */
  parIndent: number;
  /** Vertical space between paragraphs: `\parskip`, or a list's `\parsep`. */
  parSkip: number;
  parSkipStretch: number;
  /**
   * `\parskip` has no shrink component in `latex.ltx` (`0pt plus 1pt`), but a
   * list's `\parsep` does — `4pt plus2pt minus1pt` at depth 1 — so the shrink
   * is carried separately rather than being assumed symmetric with the stretch.
   */
  parSkipShrink: number;
  /** Nesting depth of enclosing lists, for `size10.clo`'s spacing tables. */
  listDepth: number;
  allowFootnotes: boolean;
  /** `InlineOptions.footnotesRefusedIn`, carried down to every inline list. */
  footnotesRefusedIn?: string;
}

function bodyEnv(design: PageDesign): BlockEnv {
  return {
    measure: design.textWidth,
    left: 0,
    size: design.sizes.normalsize,
    parIndent: design.parIndent,
    parSkip: 0,
    parSkipStretch: design.parSkipStretch,
    parSkipShrink: 0,
    listDepth: 0,
    allowFootnotes: true,
  };
}

function breakOptions(
  ctx: LayoutContext,
  at: SourceRef,
  extra: Partial<LineBreakParams> = {},
): Partial<LineBreakParams> {
  return {
    at,
    shaper: ctx.shaper,
    hyphenateFont: (font) => !font.id.startsWith("lmmono"),
    ...extra,
  };
}

function pushParagraph(col: Column, ctx: LayoutContext, hlist: HList, env: BlockEnv, at: SourceRef): void {
  const result = breakParagraph(hlist, env.measure, breakOptions(ctx, at));
  for (const d of result.diagnostics) ctx.diagnostics.push(d);
  spend(ctx.budget, result.steps);

  const { clubPenalty, widowPenalty } = col.design;
  for (let i = 0; i < result.lines.length; i++) {
    const line = result.lines[i] as HBox;
    pushBox(col, line, env.size.baselineSkip, env.left);
    if (result.lines.length <= 2) continue;
    if (i === 0) pushPenalty(col, clubPenalty);
    else if (i === result.lines.length - 2) pushPenalty(col, widowPenalty);
  }
}

function layoutParagraph(block: ParagraphBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const indent = block.indent && !col.suppressIndent;
  col.suppressIndent = false;
  const prefix: HNode[] = indent ? [paragraphIndent(env.parIndent)] : [];
  const hlist = inlinesToHList(block.content, ctx, {
    size: env.size.size,
    at: block.loc,
    allowFootnotes: env.allowFootnotes,
    footnotesRefusedIn: env.footnotesRefusedIn,
    prefix,
  });
  if (hlist.length === prefix.length) return;
  pushParagraph(col, ctx, hlist, env, block.loc);
}

function layoutHeading(block: HeadingBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const design = ctx.design;
  const spec = HEADING_DESIGN[block.level];
  const size = design.sizes[spec.size];
  const ex = parseDimension("1ex", design.sizes.normalsize.size) ?? 0;

  pushPenalty(col, design.secPenalty);
  addVspace(col, spec.beforeEx * ex, ex / 2, ex / 5);

  const prefix: HNode[] = [{ kind: "marker", name: block.marker }];
  if (block.number !== null) {
    const numberStyle = block.title[0]?.kind === "text" ? block.title[0].style : null;
    const face = resolveFace(
      ctx,
      numberStyle?.font ?? { family: "serif", weight: "bold", slant: "upright" },
      size.size,
    );
    if (face !== null) {
      prefix.push(shapeRun(face, block.number, ctx.shaper));
      prefix.push(kern(size.size));
    }
  }
  const hang = measureNodes(prefix, "h").natural;

  const hlist = inlinesToHList(block.title, ctx, {
    size: size.size,
    at: block.loc,
    allowFootnotes: env.allowFootnotes,
    footnotesRefusedIn: env.footnotesRefusedIn,
    prefix,
  });
  const headingEnv: BlockEnv = { ...env, size };
  const result = breakParagraph(
    hlist,
    hang > 0 ? [env.measure, env.measure - hang] : env.measure,
    breakOptions(ctx, block.loc, { rightSkip: glue(0, 1, 0, 1, 0) }),
  );
  for (const d of result.diagnostics) ctx.diagnostics.push(d);
  spend(ctx.budget, result.steps);
  for (let i = 0; i < result.lines.length; i++) {
    pushBox(col, result.lines[i] as HBox, headingEnv.size.baselineSkip, env.left + (i === 0 ? 0 : hang));
  }

  pushPenalty(col, INFINITE_PENALTY);
  addVspace(col, spec.afterEx * ex, ex / 5, 0);
}

function layoutRunInParagraph(
  heading: HeadingBlock,
  next: ParagraphBlock,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
): void {
  const design = ctx.design;
  const spec = HEADING_DESIGN[heading.level];
  const size = design.sizes[spec.size];
  const ex = parseDimension("1ex", design.sizes.normalsize.size) ?? 0;

  pushPenalty(col, design.secPenalty);
  addVspace(col, spec.beforeEx * ex, ex / 2, ex / 5);

  const prefix: HNode[] = [paragraphIndent(env.parIndent), { kind: "marker", name: heading.marker }];
  if (heading.number !== null) {
    const numberStyle = heading.title[0]?.kind === "text" ? heading.title[0].style : null;
    const face = resolveFace(
      ctx,
      numberStyle?.font ?? { family: "serif", weight: "bold", slant: "upright" },
      size.size,
    );
    if (face !== null) {
      prefix.push(shapeRun(face, heading.number, ctx.shaper));
      prefix.push(kern(size.size));
    }
  }

  const gap: Inline = {
    kind: "space",
    style: { font: { family: "serif", weight: "regular", slant: "upright" }, underline: false },
    loc: heading.loc,
  };
  const combined: Inline[] = [...heading.title, gap, ...next.content];

  const hlist = inlinesToHList(combined, ctx, {
    size: env.size.size,
    at: heading.loc,
    allowFootnotes: env.allowFootnotes,
    footnotesRefusedIn: env.footnotesRefusedIn,
    prefix,
  });
  pushParagraph(col, ctx, hlist, env, heading.loc);
}

function flushPendingPrefix(col: Column, baselineSkip: number): void {
  const prefix = col.pendingPrefix;
  if (prefix === null) return;
  col.pendingPrefix = null;
  pushBox(col, hpack(prefix, "natural").box, baselineSkip, 0);
}

function layoutList(
  block: ListBlock,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
  leftMarginOverride?: number,
): void {
  flushPendingPrefix(col, env.size.baselineSkip);
  const spacing = listSpacing(ctx.design, block.depth);
  const leftMargin = leftMarginOverride ?? spacing.leftMargin;
  const labelWidth = leftMargin - spacing.labelSep;
  addVspace(col, spacing.topSep, spacing.topStretch, spacing.topShrink);

  const inner: BlockEnv = {
    ...env,
    measure: env.measure - leftMargin,
    left: env.left + leftMargin,
    parSkip: spacing.parSep,
    parSkipStretch: spacing.parStretch,
    parSkipShrink: spacing.parShrink,
    listDepth: block.depth,
  };

  for (let i = 0; i < block.items.length; i++) {
    if (!spend(ctx.budget)) break;
    if (i > 0) addVspace(col, spacing.itemSep, spacing.itemStretch, spacing.itemShrink);
    layoutItem(block, block.items[i] as ListItem, col, ctx, inner, labelWidth, spacing.labelSep);
  }

  addVspace(col, spacing.topSep, spacing.topStretch, spacing.topShrink);
}

function layoutItem(
  block: ListBlock,
  item: ListItem,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
  labelWidth: number,
  labelSep: number,
): void {
  if (block.variant === "description") {
    col.suppressIndent = true;
    layoutDescriptionItem(item, col, ctx, env, labelWidth + labelSep);
    col.suppressIndent = false;
    return;
  }

  const label = itemLabel(block, item, ctx, env.size.size);
  if (label !== null) {
    const box = hpack([glue(0, 1, 1, 1, 1), label], labelWidth).box;
    col.pendingPrefix = [kern(env.left - labelWidth - labelSep), box, kern(labelSep)];
  }

  col.suppressIndent = true;
  layoutBlocks(item.content, col, ctx, env);
  col.suppressIndent = false;
  flushPendingPrefix(col, env.size.baselineSkip);
}

function layoutDescriptionItem(
  item: ListItem,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
  leftMargin: number,
): void {
  const merged = runInLabel(item, item.content);
  const first = merged[0];
  const rest = merged.slice(1);

  if (first === undefined || first.kind !== "paragraph") {
    layoutBlocks(merged, col, ctx, env);
    return;
  }

  const hlist = inlinesToHList(first.content, ctx, {
    size: env.size.size,
    at: first.loc,
    allowFootnotes: env.allowFootnotes,
    footnotesRefusedIn: env.footnotesRefusedIn,
  });
  if (hlist.length > 0) {
    const result = breakParagraph(hlist, [env.measure + leftMargin, env.measure], breakOptions(ctx, first.loc));
    for (const d of result.diagnostics) ctx.diagnostics.push(d);
    spend(ctx.budget, result.steps);
    for (let i = 0; i < result.lines.length; i++) {
      pushBox(col, result.lines[i] as HBox, env.size.baselineSkip, env.left + (i === 0 ? -leftMargin : 0));
    }
  }
  layoutBlocks(rest, col, ctx, env);
}

function itemLabel(block: ListBlock, item: ListItem, ctx: LayoutContext, size: number): HBox | null {
  if (item.label === null) {
    const face = resolveFace(ctx, { family: "serif", weight: "regular", slant: "upright" }, size);
    if (face === null) return null;
    return hpack([shapeRun(face, itemizeLabel(block.variantDepth), ctx.shaper)], "natural").box;
  }
  const nodes = inlinesToHList(item.label, ctx, {
    size,
    at: item.loc,
    allowFootnotes: false,
    footnotesRefusedIn: "in a list item's own \\item[...] label",
  });
  if (nodes.length === 0) return null;
  return hpack(nodes, "natural").box;
}

function runInLabel(item: ListItem, content: readonly Block[]): Block[] {
  const label = item.label;
  if (label === null || label.length === 0) return content.slice();
  const first = content[0];
  const gap: Inline = {
    kind: "space",
    style: (label[label.length - 1] as Inline & { style?: TextStyle }).style ?? {
      font: { family: "serif", weight: "bold", slant: "upright" },
      underline: false,
    },
    loc: item.loc,
  };
  if (first === undefined || first.kind !== "paragraph") {
    return [{ kind: "paragraph", content: [...label, gap], indent: false, loc: item.loc }, ...content];
  }
  const merged: ParagraphBlock = {
    ...first,
    content: [...label, gap, ...first.content],
    indent: false,
  };
  return [merged, ...content.slice(1)];
}

function layoutVerbatim(block: VerbatimBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const spacing = listSpacing(ctx.design, Math.max(env.listDepth, 1));
  addVspace(col, spacing.topSep, spacing.topStretch, spacing.topShrink);

  const face = resolveFace(ctx, { family: "mono", weight: "regular", slant: "upright" }, env.size.size);
  if (face === null) return;

  for (const line of block.lines) {
    if (!spend(ctx.budget)) break;
    const nodes: HNode[] = line === "" ? [strut(env.size)] : [shapeRun(face, line, ctx.shaper)];
    const box = hpack(nodes, "natural").box;
    if (box.width > env.measure + ctx.design.lineSkip) {
      ctx.diagnostics.push(
        warning(
          "overfull-box",
          block.loc,
          `verbatim line overflows the measure by ${(box.width - env.measure).toFixed(2)}pt; verbatim text is never broken`,
          "verbatim",
        ),
      );
    }
    pushBox(col, box, env.size.baselineSkip, env.left);
  }

  addVspace(col, spacing.topSep, spacing.topStretch, spacing.topShrink);
}

function strut(size: FontSize): HBox {
  return {
    kind: "hbox",
    width: 0,
    height: 0.7 * size.baselineSkip,
    depth: 0.3 * size.baselineSkip,
    shift: 0,
    glueSet: null,
    content: [],
  };
}

function pushCentred(
  col: Column,
  ctx: LayoutContext,
  inlines: readonly Inline[],
  env: BlockEnv,
  size: FontSize,
  at: SourceRef,
): void {
  const hlist = inlinesToHList(inlines, ctx, {
    size: size.size,
    at,
    allowFootnotes: env.allowFootnotes,
    footnotesRefusedIn: env.footnotesRefusedIn,
  });
  while (hlist.length > 0 && (hlist[hlist.length - 1] as HNode).kind === "glue") hlist.pop();
  if (hlist.length === 0) return;
  const fil = glue(0, 1, 0, 1, 0);
  const result = breakParagraph(
    hlist,
    env.measure,
    breakOptions(ctx, at, { leftSkip: fil, rightSkip: fil, finish: false }),
  );
  for (const d of result.diagnostics) ctx.diagnostics.push(d);
  spend(ctx.budget, result.steps);
  for (const line of result.lines) pushBox(col, line, size.baselineSkip, env.left);
}

function layoutTitle(block: TitleBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const sizes = ctx.design.sizes;
  const em = sizes.normalsize.size;
  pushBox(col, hpack([], "natural").box, env.size.baselineSkip, env.left);
  addVspace(col, 2 * em);
  pushCentred(col, ctx, block.title, env, sizes.LARGE, block.loc);
  pushGlue(col, 1.5 * em);
  pushCentred(col, ctx, block.author, env, sizes.large, block.loc);
  if (block.date !== null) {
    pushGlue(col, 1 * em);
    pushCentred(col, ctx, block.date, env, sizes.large, block.loc);
  }
  pushGlue(col, 1.5 * em);
}

function layoutAbstract(block: AbstractBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const sizes = ctx.design.sizes;
  const em = sizes.normalsize.size;
  addVspace(col, em);
  pushCentred(
    col,
    ctx,
    [
      {
        kind: "text",
        text: "Abstract",
        style: { font: { family: "serif", weight: "bold", slant: "upright" }, underline: false },
        loc: block.loc,
      },
    ],
    { ...env, size: sizes.small },
    sizes.small,
    block.loc,
  );
  pushGlue(col, 0.5 * em);
  const quoted = listSpacing(ctx.design, 1).leftMargin;
  layoutBlocks(block.content, col, ctx, {
    ...env,
    size: sizes.small,
    measure: env.measure - 2 * quoted,
    left: env.left + quoted,
    parIndent: 1.5 * em,
  });
  addVspace(col, em);
}

function layoutToc(document: LatexDocument, col: Column, ctx: LayoutContext, env: BlockEnv, at: SourceRef): void {
  const design = ctx.design;
  const em = design.sizes.normalsize.size;

  layoutHeading(
    {
      kind: "heading",
      level: "section",
      number: null,
      title: [
        {
          kind: "text",
          text: "Contents",
          style: { font: { family: "serif", weight: "bold", slant: "upright" }, underline: false },
          loc: at,
        },
      ],
      marker: "toc:contents",
      loc: at,
    },
    col,
    ctx,
    env,
  );

  const pnumWidth = TOC_PAGE_NUMBER_WIDTH_EM * em;
  for (const entry of document.toc) {
    if (!spend(ctx.budget)) break;
    pushTocEntry(entry, col, ctx, env, pnumWidth, at);
  }
}

function tocTitle(entry: TocEntry, weight: "bold" | "regular", ctx: LayoutContext): Inline[] {
  const title: Inline[] = [];
  for (const inline of entry.title) {
    if (inline.kind === "marker") continue;
    if (inline.kind === "footnote") {
      ctx.diagnostics.push(
        warning(
          "unsupported",
          inline.loc,
          "a \\footnote in a section title is set at the heading only; this engine does not repeat it in the table of contents",
          "\\footnote",
        ),
      );
      continue;
    }
    title.push(
      inline.kind === "text"
        ? { ...inline, style: { ...inline.style, font: { ...inline.style.font, weight } } }
        : inline,
    );
  }
  return title;
}

function pushTocEntry(
  entry: TocEntry,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
  pnumWidth: number,
  at: SourceRef,
): void {
  const design = ctx.design;
  const size = design.sizes.normalsize;
  const { indent, numberWidth } = tocIndent(design, entry.level);
  const bold = entry.level === "section";
  if (bold) addVspace(col, design.sizes.normalsize.size, 1, 0);

  const prefix: HNode[] = [];
  if (entry.number !== null) {
    const face = resolveFace(ctx, { family: "serif", weight: bold ? "bold" : "regular", slant: "upright" }, size.size);
    if (face !== null) {
      prefix.push(hpack([shapeRun(face, entry.number, ctx.shaper), glue(0, 1, 0, 1, 0)], numberWidth).box);
    }
  }

  const tocWeight: "bold" | "regular" = bold ? "bold" : "regular";
  const title = tocTitle(entry, tocWeight, ctx);
  const hlist = inlinesToHList(title, ctx, { size: size.size, at, allowFootnotes: false, prefix });
  while (hlist.length > 0 && (hlist[hlist.length - 1] as HNode).kind === "glue") hlist.pop();

  const measure = env.measure - indent;
  const page = ctx.pageOf.get(entry.marker);
  const numberFace = resolveFace(ctx, { family: "serif", weight: "regular", slant: "upright" }, size.size);
  if (numberFace !== null) {
    const titleWidth = measureNodes(hlist, "h").natural;
    const gap = measure - titleWidth - pnumWidth;
    const leader = bold ? null : buildDotLeader(numberFace, ctx.shaper, gap);

    hlist.push(penalty(INFINITE_PENALTY));
    if (leader === null) hlist.push(glue(0, 1, 0, 1, 0));
    else for (const node of leader) hlist.push(node);
    hlist.push(penalty(INFINITE_PENALTY));
    hlist.push(
      hpack(
        [glue(0, 1, 1, 1, 1), shapeRun(numberFace, page === undefined ? UNKNOWN_PAGE : String(page), ctx.shaper)],
        pnumWidth,
      ).box,
    );
  }

  const result = breakParagraph(hlist, measure, breakOptions(ctx, at, { finish: false }));
  for (const d of result.diagnostics) ctx.diagnostics.push(d);
  spend(ctx.budget, result.steps);
  for (const line of result.lines) pushBox(col, line, size.baselineSkip, env.left + indent);
}

function buildDotLeader(face: TextFace, shaper: Shaper, width: number): HNode[] | null {
  const dot = shapeRun(face, ".", shaper);
  const pad = 0.25 * face.size;
  const cell = dot.width + 2 * pad;
  if (width <= 0 || cell <= 0) return null;
  const count = Math.floor(width / cell);
  if (count < 1) return null;
  const content: HNode[] = [];
  for (let i = 0; i < count; i++) content.push(kern(pad), dot, kern(pad));
  content.push(glue(0, 1, 0, 1, 0));
  return content;
}

function footnoteMarkBox(box: HBox, size: number): HBox {
  box.shift = -SUPERSCRIPT_RAISE * size;
  return box;
}

function prepareFootnote(note: FootnoteInline, ctx: LayoutContext): PreparedFootnote {
  const design = ctx.design;
  const size = design.sizes.footnotesize;
  const em = size.size;
  const col = newColumn(design);
  const env: BlockEnv = {
    measure: design.textWidth,
    left: 0,
    size,
    parIndent: em,
    parSkip: 0,
    parSkipStretch: 0,
    parSkipShrink: 0,
    listDepth: 0,
    allowFootnotes: false,
    footnotesRefusedIn: "inside another footnote's text",
  };

  const markFace = resolveFace(ctx, note.style.font, design.sizes.scriptsize.size);
  const markBox: HNode[] =
    markFace === null
      ? []
      : [footnoteMarkBox(hpack([glue(0, 1, 1, 1, 1), shapeRun(markFace, note.label, ctx.shaper)], 1.8 * em).box, em)];

  const blocks = note.content;
  const first = blocks[0];
  if (first !== undefined && first.kind === "paragraph") {
    const hlist = inlinesToHList(first.content, ctx, {
      size: size.size,
      at: note.loc,
      allowFootnotes: env.allowFootnotes,
      footnotesRefusedIn: env.footnotesRefusedIn,
      prefix: markBox,
    });
    pushParagraph(col, ctx, hlist, env, note.loc);
    layoutBlocks(blocks.slice(1), col, ctx, env);
  } else {
    if (markBox.length > 0) pushBox(col, hpack(markBox, "natural").box, size.baselineSkip, 0);
    layoutBlocks(blocks, col, ctx, env);
  }

  return { number: note.number, list: col.list, height: measureNodes(col.list, "v").natural, loc: note.loc };
}

function floatContext(ctx: LayoutContext, env: BlockEnv): FloatContext {
  return {
    design: ctx.design,
    measure: env.measure,
    size: env.size.size,
    bodySize: env.size,
    shaper: ctx.shaper,
    budget: ctx.budget,
    diagnostics: ctx.diagnostics,
    file: ctx.file,
    setBlocks: (blocks, measure) => setBlocksAsVList(blocks, ctx, env, measure),
    setInlines: (inlines, size, at) =>
      inlinesToHList(inlines, ctx, {
        size,
        at,
        allowFootnotes: false,
        footnotesRefusedIn: "a float",
      }),
  };
}

function tableContext(ctx: LayoutContext, env: BlockEnv): TableContext {
  return {
    design: ctx.design,
    measure: env.measure,
    size: env.size.size,
    bodySize: env.size,
    shaper: ctx.shaper,
    budget: ctx.budget,
    diagnostics: ctx.diagnostics,
    file: ctx.file,
    setInlines: (inlines, size, at) =>
      inlinesToHList(inlines, ctx, {
        size,
        at,
        allowFootnotes: false,
        footnotesRefusedIn: "a table cell",
      }),
    breakCell: (hlist, width, at) => {
      const result = breakParagraph(hlist, width, breakOptions(ctx, at));
      for (const d of result.diagnostics) ctx.diagnostics.push(d);
      spend(ctx.budget, result.steps);
      return result.lines;
    },
  };
}

function mathContext(ctx: LayoutContext, face: TextFace): MathContext {
  return { renderer: ctx.math, face, diagnostics: ctx.diagnostics, reported: ctx.reportedMath };
}

function displayMathContext(ctx: LayoutContext, face: TextFace, env: BlockEnv): DisplayMathContext {
  return {
    ...mathContext(ctx, face),
    measure: env.measure,
    setInlines: (inlines, at) =>
      inlinesToHList(inlines, ctx, {
        size: env.size.size,
        at,
        allowFootnotes: false,
        footnotesRefusedIn: "an equation number",
      }),
  };
}

function imageContext(ctx: LayoutContext, size: number, measure: number): ImageContext {
  return {
    design: ctx.design,
    measure,
    size,
    files: ctx.files,
    diagnostics: ctx.diagnostics,
    file: ctx.file,
    reported: ctx.reportedImages,
  };
}

function setBlocksAsVList(blocks: readonly Block[], ctx: LayoutContext, env: BlockEnv, measure: number): VList {
  const col = newColumn(ctx.design);
  layoutBlocks(blocks, col, ctx, { ...env, measure, left: 0 });
  return col.list;
}

function layoutFloat(block: FloatBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const prepared = prepareFloat(block, floatContext(ctx, env));
  if (prepared === null) return;
  const marker = floatMarker(ctx.floats.size);
  ctx.floats.set(marker, prepared);
  col.list.push({ kind: "marker", name: marker });
}

function layoutTable(block: TableBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const box = setTable(block, tableContext(ctx, env));
  if (box === null) return;
  pushBox(col, box, env.size.baselineSkip, env.left);
}

function layoutDisplayMath(block: DisplayMathBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  const face = resolveFace(ctx, DEFAULT_TEXT_STYLE.font, env.size.size);
  if (face === null) return;

  const set = setDisplayMath(block, displayMathContext(ctx, face, env));
  if (set === null) return;

  addVspace(col, ABOVE_DISPLAY_SKIP.natural, ABOVE_DISPLAY_SKIP.stretch, ABOVE_DISPLAY_SKIP.shrink);
  pushBox(col, set.box, env.size.baselineSkip, env.left);
  pushGlue(col, BELOW_DISPLAY_SKIP.natural, BELOW_DISPLAY_SKIP.stretch, BELOW_DISPLAY_SKIP.shrink);
}

function layoutBibliography(block: BibliographyBlock, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  if (block.content.length === 0) return;

  const measuredWidth = block.widestLabel === null ? null : measureWidestLabel(block.widestLabel, ctx, env, block.loc);
  if (measuredWidth === null) {
    layoutBlocks(block.content, col, ctx, env);
    return;
  }

  for (const child of block.content) {
    if (!spend(ctx.budget)) return;
    if (child.kind === "list") {
      const labelSep = listSpacing(ctx.design, child.depth).labelSep;
      layoutList(child, col, ctx, env, measuredWidth + labelSep);
      continue;
    }
    layoutBlock(child, col, ctx, env);
  }
}

function measureWidestLabel(widestLabel: string, ctx: LayoutContext, env: BlockEnv, at: SourceRef): number | null {
  if (!spend(ctx.budget)) return null;
  const inline: Inline = { kind: "text", text: `[${widestLabel}]`, style: DEFAULT_TEXT_STYLE, loc: at };
  const nodes = inlinesToHList([inline], ctx, {
    size: env.size.size,
    at,
    allowFootnotes: false,
    footnotesRefusedIn: "in a bibliography's widest-label measurement",
  });
  if (nodes.length === 0) return null;
  return measureNodes(nodes, "h").natural;
}

function layoutFloatList(
  document: LatexDocument,
  floatClass: FloatClass,
  col: Column,
  ctx: LayoutContext,
  env: BlockEnv,
  at: SourceRef,
): void {
  layoutHeading(
    {
      kind: "heading",
      level: "section",
      number: null,
      title: [
        {
          kind: "text",
          text: floatClass === "figure" ? "List of Figures" : "List of Tables",
          style: { font: { family: "serif", weight: "bold", slant: "upright" }, underline: false },
          loc: at,
        },
      ],
      marker: `listof:${floatClass}`,
      loc: at,
    },
    col,
    ctx,
    env,
  );

  const pnumWidth = TOC_PAGE_NUMBER_WIDTH_EM * ctx.design.sizes.normalsize.size;
  for (const entry of document.floatList) {
    if (!spend(ctx.budget)) break;
    if (entry.floatClass !== floatClass) continue;
    pushTocEntry(floatListEntry(entry), col, ctx, env, pnumWidth, at);
  }
}

function floatListEntry(entry: FloatListEntry): TocEntry {
  return { level: "subsection", number: entry.number, title: entry.title, marker: entry.marker };
}

function layoutBlocks(blocks: readonly Block[], col: Column, ctx: LayoutContext, env: BlockEnv): void {
  for (let i = 0; i < blocks.length; i++) {
    if (!spend(ctx.budget)) return;
    const block = blocks[i] as Block;
    if (i > 0 && block.kind === "paragraph" && (blocks[i - 1] as Block).kind === "paragraph") {
      pushGlue(col, env.parSkip, env.parSkipStretch, env.parSkipShrink);
    }
    if (block.kind === "heading" && block.level === "paragraph") {
      const next = blocks[i + 1];
      if (next !== undefined && next.kind === "paragraph") {
        layoutRunInParagraph(block, next, col, ctx, env);
        col.suppressIndent = false;
        i++;
        continue;
      }
    }
    layoutBlock(block, col, ctx, env);
  }
}

function layoutBlock(block: Block, col: Column, ctx: LayoutContext, env: BlockEnv): void {
  switch (block.kind) {
    case "paragraph":
      layoutParagraph(block, col, ctx, env);
      return;
    case "heading":
      layoutHeading(block, col, ctx, env);
      col.suppressIndent = true;
      return;
    case "marker":
      col.list.push({ kind: "marker", name: block.name });
      return;
    case "list":
      col.suppressIndent = false;
      layoutList(block, col, ctx, env);
      return;
    case "verbatim":
      col.suppressIndent = false;
      layoutVerbatim(block, col, ctx, env);
      return;
    case "abstract":
      col.suppressIndent = false;
      layoutAbstract(block, col, ctx, env);
      return;
    case "title":
      col.suppressIndent = false;
      layoutTitle(block, col, ctx, env);
      return;
    case "toc":
      ctx.diagnostics.push(
        warning(
          "unsupported",
          block.loc,
          "\\tableofcontents inside another environment is not implemented; it sets nothing here",
          "\\tableofcontents",
        ),
      );
      return;
    case "pagebreak":
      pushPenalty(col, EJECT_PENALTY);
      return;
    case "float":
      col.suppressIndent = false;
      layoutFloat(block, col, ctx, env);
      return;
    case "table":
      col.suppressIndent = false;
      layoutTable(block, col, ctx, env);
      return;
    case "displaymath":
      col.suppressIndent = false;
      layoutDisplayMath(block, col, ctx, env);
      return;
    case "bibliography":
      col.suppressIndent = false;
      layoutBibliography(block, col, ctx, env);
      return;
    case "caption":
      ctx.diagnostics.push(
        warning(
          "unsupported",
          block.loc,
          "\\caption reached the main vertical list rather than the float that owns it; it sets nothing here",
          "\\caption",
        ),
      );
      return;
    case "listof":
      ctx.diagnostics.push(
        warning(
          "unsupported",
          block.loc,
          `\\listof${block.floatClass === "figure" ? "figures" : "tables"} inside another environment is not implemented; it sets nothing here`,
          `\\listof${block.floatClass === "figure" ? "figures" : "tables"}`,
        ),
      );
      return;
    default: {
      const unhandled: never = block;
      throw new Error(`layout: unhandled block kind ${String((unhandled as { kind: string }).kind)}`);
    }
  }
}

/**
 * The document as one vertical list, plus the footnotes its lines carry.
 *
 * Call once per layout pass. `ctx.pageOf` supplies the page numbers a table of
 * contents prints; `\pageref` is handled the other way round, by the document
 * layer rewriting `ReferenceInline.text` between passes.
 */
export function buildVerticalList(document: LatexDocument, ctx: LayoutContext): VList {
  const col = newColumn(ctx.design);
  const env = bodyEnv(ctx.design);
  for (let i = 0; i < document.blocks.length; i++) {
    if (!spend(ctx.budget)) break;
    const block = document.blocks[i] as Block;
    if (block.kind === "toc") {
      layoutToc(document, col, ctx, env, block.loc);
      continue;
    }
    if (block.kind === "listof") {
      layoutFloatList(document, block.floatClass, col, ctx, env, block.loc);
      continue;
    }
    if (i > 0 && block.kind === "paragraph" && (document.blocks[i - 1] as Block).kind === "paragraph") {
      pushGlue(col, env.parSkip, env.parSkipStretch, env.parSkipShrink);
    }
    if (block.kind === "heading" && block.level === "paragraph") {
      const next = document.blocks[i + 1];
      if (next !== undefined && next.kind === "paragraph") {
        layoutRunInParagraph(block, next, col, ctx, env);
        col.suppressIndent = false;
        i++;
        continue;
      }
    }
    layoutBlock(block, col, ctx, env);
  }
  return col.list;
}
