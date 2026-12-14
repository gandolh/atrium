import type { Diagnostic } from "@ebook-reader/shared";
import type { FontHandle, FontProvider, PositionedGlyph } from "../font/handle.ts";
import type { DecodedImage } from "../image/decoded.ts";
import type { SvgDocument } from "../pdf/svg.ts";
import type { SourceRef } from "../diagnostics.ts";
import { error, unsupported, warning, wholeFile } from "../diagnostics.ts";
import type { Budget } from "../macro/budget.ts";
import { spend } from "../macro/budget.ts";
import type { PageDesign } from "./design.ts";
import type { PreparedFloat } from "./float.ts";
import {
  BOTTOM_FRACTION,
  FLOAT_SEP,
  FP_SEP,
  INTEXT_SEP,
  TEXT_FLOAT_SEP,
  TEXT_FRACTION,
  TOP_FRACTION,
  floatBox,
  onlyPlacement,
  placementOrder,
} from "./float.ts";
import type { Extent } from "./glue.ts";
import { AWFUL_BAD, INF_BAD, addNodeExtent, computeGlueSet, hpack, setWidth, zeroExtent } from "./glue.ts";
import type { Shaper } from "./hlist.ts";
import { shapeRun } from "./hlist.ts";
import type { GlueSet, HBox, HNode, VList, VNode } from "./model.ts";
import { EJECT_PENALTY, INFINITE_PENALTY, kern } from "./model.ts";
import type { PreparedFootnote } from "./vlist.ts";

/**
 * Positioned output: the last thing layout produces and the only thing PDF
 * emission reads. A `Page` is flat on purpose — the box tree's nesting has
 * already been resolved into absolute coordinates, so emission is a loop, and
 * a golden dump is a readable transcript of it.
 *
 * **Coordinates are y-down from the page's top-left corner, in points.** That
 * is the opposite of PDF's y-up-from-bottom-left; emission converts with
 * `pdfY = page.height - y` at the single point where it writes bytes. Y-down is
 * chosen here because layout builds a page from the top down and because a
 * golden dump then reads in the order a human reads the page — which is the
 * dump format's whole job.
 */

/** A run of glyphs placed on a page. This is what PDF emission writes. */
export interface GlyphRun {
  readonly kind: "glyphrun";
  /** Left edge of the run. */
  x: number;
  /** The run's **baseline**, not its top. */
  y: number;
  font: FontHandle;
  /** Type size in points. */
  size: number;
  glyphs: PositionedGlyph[];
  /** Sum of the glyph advances — where the next run would start. */
  width: number;
  /** The source characters, for `/ToUnicode` and for golden dumps. */
  text: string;
}

/** A filled rectangle placed on a page. `y` is its **top** edge. */
export interface PlacedRule {
  readonly kind: "rule";
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A picture placed on a page — `\includegraphics`. `y` is its **top**
 * edge, like a rule's, and `width`/`height` are the size it was placed at, not
 * its pixel grid.
 *
 * The decoded image rides along instead of being fetched at emission time
 * because emission has no file map to fetch from (the engine performs no I/O,
 * D38). `path` is the file-map key, and `pdf/render.ts` embeds one `XObject` per
 * distinct `path` — so a logo on forty pages is forty of these items and one
 * copy of the bytes.
 */
export interface PlacedImage {
  readonly kind: "image";
  x: number;
  y: number;
  width: number;
  height: number;
  path: string;
  image: DecodedImage;
}

/**
 * A set formula placed on a page — `$x^2$` or a display. `y` is its
 * **top** edge, like a rule's and an image's, and `height` is the whole box:
 * the formula's height *and* its depth, since a formula hangs below the
 * baseline it was placed on.
 *
 * The picture rides along, already parsed, for the reason `PlacedImage` carries
 * its bytes: emission has nothing to look anything up in (the engine performs no
 * I/O, D38). `pdf/content.ts` maps the SVG's viewBox onto this rectangle and
 * writes path operators straight into the page's content stream — no `XObject`,
 * no resource dictionary, nothing to register.
 */
export interface PlacedMath {
  readonly kind: "math";
  x: number;
  y: number;
  width: number;
  height: number;
  /** The MathJax `<svg>`, parsed during layout so a failure could name a source line. */
  picture: SvgDocument;
  /** The TeX it was set from, for golden dumps. */
  source: string;
  /** Where it was written, so an emission-time complaint still points somewhere useful. */
  loc: SourceRef;
}

export type PlacedItem = GlyphRun | PlacedRule | PlacedImage | PlacedMath;

export interface Page {
  /** 1-based, in document order. */
  number: number;
  /** Media box, in points. `\documentclass` and `geometry` decide these. */
  width: number;
  height: number;
  /** In paint order: earlier items are drawn first. */
  items: PlacedItem[];
}

const DEPLORABLE = 100_000;

export interface PageBuildOptions {
  design: PageDesign;
  /** Footnote material, keyed by the marker `vlist.ts` put beside each mark. */
  footnotes: ReadonlyMap<string, PreparedFootnote>;
  /**
   * Float material, keyed by the marker `vlist.ts` put where the float was
   * written. **Iteration order is document order** — `vlist.ts` names them
   * `float:0`, `float:1`, … as it reaches them and a `Map` preserves insertion
   * order — which is the whole basis of the no-reordering guarantee.
   *
   * Optional so that a caller laying out prose alone (and every test that
   * predates floats) needs no empty map; `compile()` always passes the real
   * one. An absent or empty map switches the queue off entirely.
   */
  floats?: ReadonlyMap<string, PreparedFloat>;
  fonts: FontProvider;
  shaper: Shaper;
  budget: Budget;
  diagnostics: Diagnostic[];
  /** The entrypoint, for diagnostics with no better position. */
  file: string;
  maxPages: number;
}

export interface PageBuildResult {
  pages: Page[];
  /** Where every `Marker` landed — the input to the second layout pass. */
  markerPages: Map<string, number>;
}

interface PendingNote {
  index: number;
  note: PreparedFootnote;
}

type FloatSlot = "here" | "top" | "bottom";

interface PlacedFloat {
  float: PreparedFloat;
  where: FloatSlot;
  /**
   * The vertical-list index that pulled it onto this page — its own marker's
   * position. Exactly `PendingNote.index`'s role, and used for exactly the same
   * thing: when the page fires at an earlier breakpoint, anything whose index
   * fell beyond the cut was never really on this page and goes back.
   */
  index: number;
}

const NO_FLOATS: ReadonlyMap<string, PreparedFloat> = new Map();

export function buildPages(list: VList, opts: PageBuildOptions): PageBuildResult {
  const { design } = opts;
  const pages: Page[] = [];
  const markerPages = new Map<string, number>();
  const at = wholeFile(opts.file);

  let start = skipDiscardable(list, 0);
  let index = start;
  let extent = zeroExtent();
  let boxes = 0;
  let notes: PendingNote[] = [];
  let insertHeight = 0;
  let best = -1;
  let bestCost = AWFUL_BAD;
  let truncated = false;

  const floats = opts.floats ?? NO_FLOATS;
  const queue: PreparedFloat[] = [...floats.values()];
  const floatOrdinal = new Map<string, number>();
  for (const name of floats.keys()) floatOrdinal.set(name, floatOrdinal.size);
  const markerIndex: number[] = [];
  let settled = 0;
  let pageFloats: PlacedFloat[] = [];

  const reset = (from: number): void => {
    start = from;
    index = from;
    extent = zeroExtent();
    boxes = 0;
    notes = [];
    insertHeight = 0;
    pageFloats = [];
    best = -1;
    bestCost = AWFUL_BAD;
  };

  const offerQueue = (upto: number, here: number | null): void => {
    while (settled + pageFloats.length < queue.length) {
      const k = settled + pageFloats.length;
      const written = markerIndex[k];
      if (written === undefined || written > upto) break;
      const float = queue[k] as PreparedFloat;
      const where = choosePosition(float, here === written, pageFloats, extent.natural + insertHeight, design);
      if (where === null) break;
      insertHeight += reserveFor(float, where, pageFloats);
      pageFloats.push({ float, where, index: written });
    }
  };

  const emitFloatPage = (before: number, relax: boolean): boolean => {
    if (settled >= queue.length || pages.length >= opts.maxPages) return false;
    const head = queue[settled] as PreparedFloat;
    if (!relax && !placementOrder(head.placement).includes("p")) return false;

    const taken: PreparedFloat[] = [];
    let height = 0;
    while (settled + taken.length < queue.length) {
      const k = settled + taken.length;
      const written = markerIndex[k];
      if (!relax && (written === undefined || written >= before)) break;
      const float = queue[k] as PreparedFloat;
      const eligible = relax
        ? taken.length === 0 || !onlyPlacement(float.placement, "h")
        : placementOrder(float.placement).includes("p");
      if (!eligible) break;
      const need = float.height + (taken.length === 0 ? 0 : FP_SEP);
      if (taken.length > 0 && height + need > design.textHeight) break;
      taken.push(float);
      height += need;
    }
    if (taken.length === 0) return false;

    for (const float of taken) reportOverflowingFloat(float, design, opts.diagnostics);
    pages.push(placeFloatPage(taken, pages.length + 1, opts, markerPages));
    settled += taken.length;
    return true;
  };

  const openPage = (): void => {
    if (queue.length === 0) return;
    for (;;) {
      offerQueue(start, null);
      if (pageFloats.length > 0) return;
      if (!emitFloatPage(start, false)) return;
    }
  };

  const fire = (breakAt: number): void => {
    const cut = breakAt < 0 ? index : breakAt;
    const carried = notes.filter((n) => n.index < cut).map((n) => n.note);
    const carriedFloats = pageFloats.filter((f) => f.index < cut);
    settled += carriedFloats.length;
    pages.push(placePage(list.slice(start, cut), pages.length + 1, carried, carriedFloats, start, opts, markerPages));
    reset(skipDiscardable(list, cut));
    openPage();
  };

  openPage();

  while (index < list.length) {
    if (!spend(opts.budget)) break;
    if (pages.length >= opts.maxPages) {
      truncated = true;
      break;
    }
    const node = list[index] as VNode;

    if (boxes > 0 && isBreakpoint(list, index)) {
      const p = node.kind === "penalty" ? node.penalty : 0;
      const cost = pageCost(extent, design.textHeight - insertHeight, p);
      if (cost <= bestCost) {
        best = index;
        bestCost = cost;
      }
      if (cost === AWFUL_BAD || p <= EJECT_PENALTY) {
        fire(best);
        continue;
      }
    }

    if (node.kind === "marker") {
      const k = floatOrdinal.get(node.name);
      if (k !== undefined) {
        markerIndex[k] = index;
        offerQueue(index, index);
      }
    }

    if (node.kind === "hbox" || node.kind === "vbox" || node.kind === "rule") {
      boxes++;
      for (const name of markersIn(node)) {
        const note = opts.footnotes.get(name);
        if (note === undefined || notes.some((n) => n.note === note)) continue;
        insertHeight += note.height + (notes.length === 0 ? footnoteBlockOverhead(design) : FOOTNOTE_GAP);
        notes.push({ index, note });
      }
      if (boxes === 1) {
        extent.natural += Math.max(design.topSkip, node.height) + node.depth;
        index++;
        continue;
      }
    }

    addNodeExtent(extent, node, "v");
    index++;
  }

  if (index > start || boxes > 0) {
    const carried = notes.map((n) => n.note);
    if (pages.length < opts.maxPages) {
      const carriedFloats = pageFloats.filter((f) => f.index < index);
      settled += carriedFloats.length;
      pages.push(
        placePage(list.slice(start, index), pages.length + 1, carried, carriedFloats, start, opts, markerPages),
      );
    } else {
      truncated = true;
    }
  }

  if (pages.length === 0) pages.push(placePage([], 1, [], [], 0, opts, markerPages));

  while (settled < queue.length) {
    if (!spend(opts.budget)) break;
    const float = queue[settled] as PreparedFloat;
    if (onlyPlacement(float.placement, "h")) {
      opts.diagnostics.push(
        unsupported(
          float.loc,
          float.construct,
          `this float asks for [h] and nothing else, and it does not fit at the point it was written ` +
            `(${float.height.toFixed(1)}pt of material); there is no other position it is allowed to take, ` +
            `so it sets nothing — give it [ht] or [htbp] to let it move`,
        ),
      );
      settled++;
      continue;
    }
    if (pages.length >= opts.maxPages) {
      truncated = true;
      break;
    }
    if (!emitFloatPage(list.length + 1, true)) break;
  }
  for (let k = settled; k < queue.length; k++) {
    const float = queue[k] as PreparedFloat;
    opts.diagnostics.push(
      warning(
        "limit-exceeded",
        float.loc,
        `this ${float.construct} was still waiting for a page when the document ran out of them; it is not in the output`,
        float.construct,
      ),
    );
  }

  if (truncated) {
    opts.diagnostics.push(
      error("limit-exceeded", at, `the document reached the ${opts.maxPages}-page cap and was truncated`),
    );
  }
  return { pages, markerPages };
}

function footnoteBlockOverhead(design: PageDesign): number {
  return design.footnoteSkip + design.footnoteRuleAbove + design.footnoteRuleThickness + design.footnoteRuleBelow;
}

function footnoteBlockHeight(notes: readonly PreparedFootnote[], design: PageDesign): number {
  if (notes.length === 0) return 0;
  let height = design.footnoteRuleAbove + design.footnoteRuleThickness + design.footnoteRuleBelow;
  for (let i = 0; i < notes.length; i++) {
    height += (notes[i] as PreparedFootnote).height + (i === 0 ? 0 : FOOTNOTE_GAP);
  }
  return height;
}

const FOOTNOTE_GAP = 2;

function isBreakpoint(list: VList, index: number): boolean {
  const node = list[index] as VNode;
  if (node.kind === "penalty") return node.penalty < INFINITE_PENALTY;
  if (node.kind === "glue") {
    const previous = list[index - 1];
    return previous !== undefined && !isDiscardable(previous);
  }
  if (node.kind === "kern") return list[index + 1]?.kind === "glue";
  return false;
}

function isDiscardable(node: VNode): boolean {
  return node.kind === "glue" || node.kind === "kern" || node.kind === "penalty";
}

function skipDiscardable(list: VList, from: number): number {
  let index = from;
  while (index < list.length && isDiscardable(list[index] as VNode)) index++;
  return index;
}

function pageCost(extent: Extent, goal: number, penaltyValue: number): number {
  const setting = computeGlueSet(extent, goal);
  const b = setting.overfull > 0 ? AWFUL_BAD : setting.badness;
  if (b >= AWFUL_BAD) return AWFUL_BAD;
  if (penaltyValue <= EJECT_PENALTY) return penaltyValue;
  if (b < INF_BAD) return b + penaltyValue;
  return DEPLORABLE;
}

function markersIn(node: VNode): string[] {
  const found: string[] = [];
  const walk = (nodes: readonly (HNode | VNode)[]): void => {
    for (const child of nodes) {
      if (child.kind === "marker") found.push(child.name);
      else if (child.kind === "hbox" || child.kind === "vbox") walk(child.content);
      else if (child.kind === "disc") walk(child.no);
    }
  };
  if (node.kind === "hbox" || node.kind === "vbox") walk(node.content);
  return found;
}

function placePage(
  body: VList,
  number: number,
  notes: readonly PreparedFootnote[],
  floats: readonly PlacedFloat[],
  bodyStart: number,
  opts: PageBuildOptions,
  markerPages: Map<string, number>,
): Page {
  const { design } = opts;
  const items: PlacedItem[] = [];
  const onMarker = (name: string): void => {
    if (!markerPages.has(name)) markerPages.set(name, number);
  };

  const tops = floats.filter((f) => f.where === "top");
  const bottoms = floats.filter((f) => f.where === "bottom");

  let bodyTop = design.marginTop;
  for (let i = 0; i < tops.length; i++) {
    const float = (tops[i] as PlacedFloat).float;
    if (i > 0) bodyTop += FLOAT_SEP;
    placeVertical(float.list, design.marginLeft, bodyTop, items, onMarker, 0);
    bodyTop += float.height;
  }
  if (tops.length > 0) bodyTop += TEXT_FLOAT_SEP;

  placeVertical(
    spliceHereFloats(body, bodyStart, floats),
    design.marginLeft,
    bodyTop,
    items,
    onMarker,
    tops.length > 0 ? 0 : design.topSkip,
  );

  if (bottoms.length > 0) {
    let height = FLOAT_SEP * (bottoms.length - 1);
    for (const slot of bottoms) height += slot.float.height;
    let y = design.marginTop + design.textHeight - footnoteBlockHeight(notes, design) - height;
    for (let i = 0; i < bottoms.length; i++) {
      const float = (bottoms[i] as PlacedFloat).float;
      if (i > 0) y += FLOAT_SEP;
      placeVertical(float.list, design.marginLeft, y, items, onMarker, 0);
      y += float.height;
    }
  }

  if (notes.length > 0) {
    placeFootnotes(notes, opts, items, onMarker);
  }

  placeFolio(number, opts, items, onMarker);

  return { number, width: design.paperWidth, height: design.paperHeight, items };
}

function spliceHereFloats(body: VList, bodyStart: number, floats: readonly PlacedFloat[]): VList {
  const here = floats.filter((f) => f.where === "here");
  if (here.length === 0) return body;
  const out: VNode[] = [];
  for (let i = 0; i < body.length; i++) {
    out.push(body[i] as VNode);
    for (const slot of here) {
      if (slot.index - bodyStart !== i) continue;
      out.push(kern(INTEXT_SEP), floatBox(slot.float), kern(INTEXT_SEP));
    }
  }
  return out;
}

function placeFolio(
  number: number,
  opts: PageBuildOptions,
  items: PlacedItem[],
  onMarker: (name: string) => void,
): void {
  const folio = renderFolio(number, opts);
  if (folio === null) return;
  const { design } = opts;
  const x = design.marginLeft + (design.textWidth - folio.width) / 2;
  placeHorizontal(folio, x, design.marginTop + design.textHeight + design.footSkip, items, onMarker);
}

function placeFloatPage(
  floats: readonly PreparedFloat[],
  number: number,
  opts: PageBuildOptions,
  markerPages: Map<string, number>,
): Page {
  const { design } = opts;
  const items: PlacedItem[] = [];
  const onMarker = (name: string): void => {
    if (!markerPages.has(name)) markerPages.set(name, number);
  };

  let height = FP_SEP * (floats.length - 1);
  for (const float of floats) height += float.height;
  let y = design.marginTop + Math.max((design.textHeight - height) / 2, 0);
  for (let i = 0; i < floats.length; i++) {
    const float = floats[i] as PreparedFloat;
    if (i > 0) y += FP_SEP;
    placeVertical(float.list, design.marginLeft, y, items, onMarker, 0);
    y += float.height;
  }

  placeFolio(number, opts, items, onMarker);
  return { number, width: design.paperWidth, height: design.paperHeight, items };
}

function choosePosition(
  float: PreparedFloat,
  atItsOwnMarker: boolean,
  taken: readonly PlacedFloat[],
  used: number,
  design: PageDesign,
): FloatSlot | null {
  for (const letter of placementOrder(float.placement)) {
    if (letter === "p") return null;
    if (letter === "h" && !atItsOwnMarker) continue;
    const where: FloatSlot = letter === "h" ? "here" : letter === "t" ? "top" : "bottom";
    if (used + reserveFor(float, where, taken) > design.textHeight) continue;
    if (!float.placement.override && !withinFractions(float, where, taken, design)) continue;
    return where;
  }
  return null;
}

function reserveFor(float: PreparedFloat, where: FloatSlot, taken: readonly PlacedFloat[]): number {
  if (where === "here") return float.height + 2 * INTEXT_SEP;
  const already = taken.some((slot) => slot.where === where);
  return float.height + (already ? FLOAT_SEP : TEXT_FLOAT_SEP);
}

function withinFractions(
  float: PreparedFloat,
  where: FloatSlot,
  taken: readonly PlacedFloat[],
  design: PageDesign,
): boolean {
  let atEnd = float.height;
  let anywhere = float.height;
  for (const slot of taken) {
    anywhere += slot.float.height;
    if (slot.where === where) atEnd += slot.float.height;
  }
  if (where === "top" && atEnd > TOP_FRACTION * design.textHeight) return false;
  if (where === "bottom" && atEnd > BOTTOM_FRACTION * design.textHeight) return false;
  return anywhere <= (1 - TEXT_FRACTION) * design.textHeight;
}

function reportOverflowingFloat(float: PreparedFloat, design: PageDesign, diagnostics: Diagnostic[]): void {
  if (float.height <= design.textHeight) return;
  diagnostics.push(
    warning(
      "overfull-box",
      float.loc,
      `this ${float.construct} is ${float.height.toFixed(1)}pt tall, taller than the ` +
        `${design.textHeight.toFixed(1)}pt of a whole page; it is placed on a page of its own anyway and ` +
        `overflows it — floats are never split across pages`,
      float.construct,
    ),
  );
}

function placeFootnotes(
  notes: readonly PreparedFootnote[],
  opts: PageBuildOptions,
  items: PlacedItem[],
  onMarker: (name: string) => void,
): void {
  const { design } = opts;
  const ruleOverhead = design.footnoteRuleAbove + design.footnoteRuleThickness + design.footnoteRuleBelow;
  const height = footnoteBlockHeight(notes, design);

  reportOverflowingFootnotes(notes, design.textHeight - ruleOverhead, opts.diagnostics);

  let y = design.marginTop + design.textHeight - height;
  y += design.footnoteRuleAbove;
  items.push({
    kind: "rule",
    x: design.marginLeft,
    y,
    width: design.textWidth * design.footnoteRuleWidthFraction,
    height: design.footnoteRuleThickness,
  });
  y += design.footnoteRuleThickness + design.footnoteRuleBelow;

  for (let i = 0; i < notes.length; i++) {
    if (i > 0) y += FOOTNOTE_GAP;
    const note = notes[i] as PreparedFootnote;
    placeVertical(note.list, design.marginLeft, y, items, onMarker, 0);
    y += note.height;
  }
}

function reportOverflowingFootnotes(
  notes: readonly PreparedFootnote[],
  maxNoteHeight: number,
  diagnostics: Diagnostic[],
): void {
  for (const note of notes) {
    if (note.height <= maxNoteHeight) continue;
    diagnostics.push(
      warning(
        "overfull-box",
        note.loc,
        `footnote ${note.number} is ${note.height.toFixed(1)}pt tall, taller than the ${maxNoteHeight.toFixed(1)}pt a footnote can ever have on this page; it is placed anyway and overflows the page — footnotes are never split across pages`,
        "\\footnote",
      ),
    );
  }
}

function renderFolio(number: number, opts: PageBuildOptions): HBox | null {
  const handle = opts.fonts.get({ family: "serif", weight: "regular", slant: "upright" });
  if (handle === undefined) return null;
  const size = opts.design.sizes.normalsize.size;
  return hpack([shapeRun({ font: handle, size }, String(number), opts.shaper)], "natural").box;
}

function placeVertical(
  list: VList,
  x: number,
  yTop: number,
  items: PlacedItem[],
  onMarker: (name: string) => void,
  topSkip: number,
): void {
  let y = yTop;
  let first = true;
  for (const node of list) {
    switch (node.kind) {
      case "glue":
        y += node.natural;
        break;
      case "kern":
        y += node.amount;
        break;
      case "penalty":
        break;
      case "marker":
        onMarker(node.name);
        break;
      case "rule":
        items.push({ kind: "rule", x, y, width: node.width, height: node.height + node.depth });
        y += node.height + node.depth;
        first = false;
        break;
      case "hbox": {
        if (first && topSkip > 0) y = yTop + Math.max(topSkip - node.height, 0);
        const baseline = y + node.height;
        placeHorizontal(node, x, baseline, items, onMarker);
        y = baseline + node.depth;
        first = false;
        break;
      }
      case "vbox": {
        if (first && topSkip > 0) y = yTop + Math.max(topSkip - node.height, 0);
        placeVertical(node.content, x + node.shift, y, items, onMarker, 0);
        y += node.height + node.depth;
        first = false;
        break;
      }
    }
  }
}

function placeHorizontal(
  box: HBox,
  x: number,
  baseline: number,
  items: PlacedItem[],
  onMarker: (name: string) => void,
): void {
  placeHNodes(box.content, x, baseline, box.glueSet, items, onMarker);
}

function placeHNodes(
  nodes: readonly HNode[],
  x: number,
  baseline: number,
  glueSet: GlueSet | null,
  items: PlacedItem[],
  onMarker: (name: string) => void,
): number {
  let pen = x;
  for (const node of nodes) {
    switch (node.kind) {
      case "glyphs":
        if (node.glyphs.length > 0) {
          items.push({
            kind: "glyphrun",
            x: pen,
            y: baseline,
            font: node.font,
            size: node.size,
            glyphs: node.glyphs,
            width: node.width,
            text: node.text,
          });
        }
        pen += node.width;
        break;
      case "glue":
        pen += setWidth(node, glueSet);
        break;
      case "kern":
        pen += node.amount;
        break;
      case "penalty":
        break;
      case "marker":
        onMarker(node.name);
        break;
      case "disc":
        pen = placeHNodes(node.no, pen, baseline, glueSet, items, onMarker);
        break;
      case "rule":
        items.push({
          kind: "rule",
          x: pen,
          y: baseline - node.height,
          width: node.width,
          height: node.height + node.depth,
        });
        pen += node.width;
        break;
      case "image":
        items.push({
          kind: "image",
          x: pen,
          y: baseline - node.height,
          width: node.width,
          height: node.height,
          path: node.path,
          image: node.image,
        });
        pen += node.width;
        break;
      case "math":
        items.push({
          kind: "math",
          x: pen,
          y: baseline - node.height,
          width: node.width,
          height: node.height + node.depth,
          picture: node.picture,
          source: node.source,
          loc: node.loc,
        });
        pen += node.width;
        break;
      case "hbox":
        placeHorizontal(node, pen, baseline + node.shift, items, onMarker);
        pen += node.width;
        break;
      case "vbox":
        placeVertical(node.content, pen + node.shift, baseline - node.height, items, onMarker, 0);
        pen += node.width;
        break;
      default: {
        const unhandled: never = node;
        throw new Error(`page: unhandled node kind ${String((unhandled as { kind: string }).kind)}`);
      }
    }
  }
  return pen;
}
