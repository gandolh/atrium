import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import { error, unsupported, warning } from "../diagnostics.ts";
import { spend } from "../macro/budget.ts";
import type { Budget } from "../macro/budget.ts";
import type {
  BibliographyBlock,
  BibItem,
  Block,
  CitationInline,
  HeadingBlock,
  Inline,
  ListBlock,
  ParagraphBlock,
  TextInline,
  TextStyle,
} from "./model.ts";
import { DEFAULT_TEXT_STYLE, UNRESOLVED_CITATION, cloneStyle } from "./model.ts";

/**
 * **Chunk 39.5**: `.bib` parsing, citation resolution, and the one built-in
 * style (numeric; author-year is deferred by the figures, tables and bibliography work).
 *
 * Chunk 39.1 parsed every citing construct into a `CitationInline` (carrying
 * raw keys) or a `BibliographyBlock` (carrying `.bib` file names, the style,
 * and any `\bibitem`s) and left two stubs here. This file fills them in:
 *
 * - a hand-written `.bib` scanner (`parseBibText` and friends) that never
 *   throws and never over-runs the step budget, because a `.bib` is user
 *   input like any `.tex` file and D38 applies to it too;
 * - `formatBibliography`, which turns parsed entries (or a `thebibliography`'s
 *   already-parsed `\bibitem`s) into an ordinary numbered list — the reuse
 *   that keeps this out of the layout layer entirely, per its own doc comment;
 * - `resolveCitations`, which assigns those numbers to every `\cite` site.
 *
 * **The numbering order.** Real BibTeX's `plain.bst` sorts alphabetically by
 * author; the figures, tables and bibliography work explicitly defers author-year styles and asks for
 * "numeric" only. What this file implements under the name the document
 * writes (`\bibliographystyle{plain}` — `IMPLEMENTED_BIB_STYLE`) is therefore
 * closer to real BibTeX's `unsrt.bst`: entries are numbered in the order they
 * are first cited, with `\nocite`-only keys taking the next numbers in the
 * order they were `\nocite`d, and `\nocite{*}` pulling in every remaining
 * entry in the order the `.bib` defined them. This is not a rename anyone
 * will notice from the numbers alone — a numeric citation looks the same
 * either way — and it is far cheaper to build correctly than an alphabetical
 * sort keyed on BibTeX's own name-formatting rules, which this engine does
 * not implement.
 *
 * **The two-map handoff.** `formatBibliography` runs once per bibliography
 * block, in document order, *before* `resolveCitations` runs once for the
 * whole document (both calls come from `doc/index.ts`'s `resolveBibliography`
 * — see its own doc comment for why the order is not arbitrary). Both
 * functions need to agree on "what number does key X have", so this file
 * keeps a `WeakMap<BibContext, Map<string, ResolvedEntry>>`: `formatBibliography`
 * writes into it once per block, `resolveCitations` only reads. Keying on the
 * `BibContext` object rather than adding a field to its public shape means a
 * fresh compile's table can never leak into another's, and lets the seam
 * documented above stay exactly the shape 39.1 published.
 */

/** The project's text files, decoded — `SourceFiles` in `doc/index.ts`. `.bib` is text. */
export type BibFiles = Readonly<Record<string, string>>;

/** What both entry points need. One object so the two calls read alike. */
export interface BibContext {
  /**
   * The whole project, decoded. `.bib` files are inputs like the `.tex` (D38):
   * the engine performs no I/O, so a name in `\bibliography{refs}` is resolved
   * against these keys — `refs`, then `refs.bib` — or it is a `missing-file`
   * diagnostic. There is no path to open.
   */
  files: BibFiles;
  /**
   * Every `\cite`/`\citep`/`\citet`/`\nocite` in the document, in source order.
   * That order *is* the numbering order (see the file's own doc comment for
   * why "plain" prints in citation order rather than alphabetically), and
   * `\nocite` sites (`style: "silent"`) contribute keys without printing.
   */
  citations: readonly CitationInline[];
  /** Where diagnostics go. Appended to, never replaced. */
  diagnostics: Diagnostic[];
  /** Spend a step per entry parsed and per key resolved. */
  budget: Budget;
  /** The entrypoint, for a diagnostic with no better position than the document. */
  file: string;
}

/** The one style the figures, tables and bibliography work implements. Everything else is a diagnostic naming it. */
export const IMPLEMENTED_BIB_STYLE = "plain";

interface ResolvedEntry {
  /** 1-based position in the reference list this key belongs to — the numeric label. */
  number: number;
  /**
   * A short "Author" / "Author and Author" / "Author et al." for `\citet`,
   * derived from the entry's `author` field. `null` when there is no author
   * to derive one from — a `misc` entry with none, or a `thebibliography`
   * entry (free-form `Block[]`, not a field the engine can pick "author" out
   * of) — in which case `\citet` falls back to the bare bracket, same as
   * `\cite`. Documented as a known simplification rather than hidden.
   */
  authorShort: string | null;
}

const RESOLVED_ENTRIES = new WeakMap<BibContext, Map<string, ResolvedEntry>>();

function tableFor(ctx: BibContext): Map<string, ResolvedEntry> {
  let table = RESOLVED_ENTRIES.get(ctx);
  if (table === undefined) {
    table = new Map();
    RESOLVED_ENTRIES.set(ctx, table);
  }
  return table;
}

/**
 * Turn one `BibliographyBlock` into the paragraphs `layout/vlist.ts` already
 * knows how to set, and assign every entry it prints a number.
 *
 * A `.bib` file can define far more entries than a document actually cites —
 * that is the point of having one bibliography shared across projects — so
 * **only cited (or `\nocite`d) entries are printed**, in citation order, which
 * is exactly what real BibTeX does too: an uncited entry sits in the `.bib`
 * forever and never reaches a `.bbl`. `\nocite{*}` is the escape hatch that
 * means "cite everything", handled by `citationOrder` below.
 */
export function formatBibliography(request: BibliographyBlock, ctx: BibContext): Block[] {
  const table = tableFor(ctx);
  return request.source === "thebibliography"
    ? formatThebibliography(request, ctx, table)
    : formatBibfile(request, ctx, table);
}

function formatBibfile(request: BibliographyBlock, ctx: BibContext, table: Map<string, ResolvedEntry>): Block[] {
  if (request.bibFiles.length === 0) {
    ctx.diagnostics.push(
      error(
        "unsupported",
        request.loc,
        `${request.construct} was given no .bib file name, so no reference list is set`,
        request.construct,
      ),
    );
    return [];
  }

  const strings = builtinStrings();
  const entries = new Map<string, BibEntry>();
  const order: string[] = [];
  let anyFileFound = false;

  for (const name of request.bibFiles) {
    const resolved = resolveBibFileName(name, ctx.files);
    if (resolved === null) {
      ctx.diagnostics.push(
        error(
          "missing-file",
          request.loc,
          `${request.construct}{${name}} — no "${name}" or "${name}.bib" in the project`,
          request.construct,
        ),
      );
      continue;
    }
    const text = ctx.files[resolved];
    if (text === undefined) throw new Error(`the bibliography file ${resolved} was resolved but has no text`);
    anyFileFound = true;
    parseBibText(text, resolved, ctx, strings, entries, order);
  }
  if (!anyFileFound) return [];

  resolveCrossrefs(entries, ctx.diagnostics);

  const printOrder = citationOrder(ctx, entries, order);
  if (printOrder.length === 0) return [];

  const items: ReferenceItem[] = printOrder.map((key, index) => {
    const entry = entries.get(key);
    if (entry === undefined) throw new Error(`the citation order names ${key}, which has no entry`);
    const number = index + 1;
    table.set(key, { number, authorShort: shortAuthor(entry.fields.get("author")) });
    return {
      label: [textInline(`[${number}]`, entry.loc)],
      content: entryParagraph(entry),
      loc: entry.loc,
    };
  });

  return [referenceHeading(request.loc), referenceList(items, request.loc)];
}

function formatThebibliography(
  request: BibliographyBlock,
  ctx: BibContext,
  table: Map<string, ResolvedEntry>,
): Block[] {
  if (request.entries.length === 0) {
    ctx.diagnostics.push(
      error(
        "unsupported",
        request.loc,
        `\`${request.construct}\` has no \\bibitem entries, so no reference list is set`,
        request.construct,
      ),
    );
    return [];
  }

  const items: ReferenceItem[] = request.entries.map((item: BibItem, index: number) => {
    const number = index + 1;
    table.set(item.key, { number, authorShort: null });
    const label: Inline[] =
      item.label !== null && item.label.length > 0
        ? [textInline("[", item.loc), ...item.label, textInline("]", item.loc)]
        : [textInline(`[${number}]`, item.loc)];
    return { label, content: item.content, loc: item.loc };
  });

  return [referenceHeading(request.loc), referenceList(items, request.loc)];
}

interface ReferenceItem {
  label: Inline[];
  content: Block[];
  loc: SourceRef;
}

function referenceHeading(at: SourceRef): HeadingBlock {
  return {
    kind: "heading",
    level: "section",
    number: null,
    title: [
      {
        kind: "text",
        text: "References",
        style: { font: { family: "serif", weight: "bold", slant: "upright" }, underline: false },
        loc: at,
      },
    ],
    marker: `bib:${at.file}:${at.line}`,
    loc: at,
  };
}

function referenceList(items: readonly ReferenceItem[], at: SourceRef): ListBlock {
  return {
    kind: "list",
    variant: "enumerate",
    depth: 1,
    variantDepth: 1,
    items: items.map((item) => ({ label: item.label, content: item.content, loc: item.loc })),
    loc: at,
  };
}

function citationOrder(ctx: BibContext, entries: ReadonlyMap<string, BibEntry>, order: readonly string[]): string[] {
  const printOrder: string[] = [];
  const seen = new Set<string>();
  const take = (key: string): void => {
    if (seen.has(key) || !entries.has(key)) return;
    seen.add(key);
    printOrder.push(key);
  };
  for (const citation of ctx.citations) {
    for (const key of citation.keys) {
      if (key === "*") {
        for (const k of order) take(k);
        continue;
      }
      take(key);
    }
  }
  return printOrder;
}

/**
 * Read the numbers `formatBibliography` assigned (it always runs first — see
 * the file's doc comment) and stamp every `\cite` site's `text` with them.
 *
 * Mutates `CitationInline.text` in place — the `\ref` mechanism, not a
 * shortcut. Nothing else on the document is touched.
 */
export function resolveCitations(ctx: BibContext): void {
  const table = tableFor(ctx);
  for (const citation of ctx.citations) {
    if (citation.keys.length === 0) {
      ctx.diagnostics.push(
        unsupported(citation.loc, citation.construct, "this citation names no key, so nothing can be resolved"),
      );
      continue;
    }

    if (citation.style === "silent") {
      for (const key of citation.keys) {
        if (key === "*") continue;
        if (!table.has(key)) {
          ctx.diagnostics.push(
            error(
              "undefined-reference",
              citation.loc,
              `${citation.construct}{${key}} — no bibliography entry for "${key}"`,
              citation.construct,
            ),
          );
        }
      }
      continue;
    }

    const resolved: ResolvedEntry[] = [];
    let allFound = true;
    for (const key of citation.keys) {
      const hit = table.get(key);
      if (hit === undefined) {
        allFound = false;
        ctx.diagnostics.push(
          error(
            "undefined-reference",
            citation.loc,
            `${citation.construct}{${key}} — no bibliography entry for "${key}"; it prints as ${UNRESOLVED_CITATION}`,
            citation.construct,
          ),
        );
        continue;
      }
      resolved.push(hit);
    }
    citation.text = allFound ? citationText(citation, resolved) : UNRESOLVED_CITATION;
  }
}

function citationText(citation: CitationInline, resolved: readonly ResolvedEntry[]): string {
  const bracket = `[${resolved.map((r) => r.number).join(", ")}]`;
  if (citation.style !== "textual") return bracket;
  const names = resolved.map((r) => r.authorShort).filter((n): n is string => n !== null);
  return names.length === 0 ? bracket : `${names.join("; ")} ${bracket}`;
}

function shortAuthor(author: string | undefined): string | null {
  if (author === undefined) return null;
  const people = author
    .split(/\s+and\s+/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (people.length === 0) return null;
  const last = (name: string): string => {
    const comma = name.indexOf(",");
    if (comma >= 0) return name.slice(0, comma).trim();
    const parts = name.split(/\s+/).filter((p) => p.length > 0);
    return parts.at(-1) ?? name;
  };
  const [first = "", second = ""] = people;
  if (people.length === 1) return last(first);
  if (people.length === 2) return `${last(first)} and ${last(second)}`;
  return `${last(first)} et al.`;
}

const ITALIC: TextStyle = { font: { family: "serif", weight: "regular", slant: "italic" }, underline: false };

function textInline(text: string, loc: SourceRef, style: TextStyle = DEFAULT_TEXT_STYLE): TextInline {
  return { kind: "text", text, style: cloneStyle(style), loc };
}

interface Piece {
  text: string;
  italic?: boolean;
}

function entryPieces(entry: BibEntry): Piece[] {
  const f = (name: string): string | undefined => entry.fields.get(name);
  const pieces: Piece[] = [];
  const author = f("author");
  const title = f("title");
  if (author !== undefined && author.length > 0) pieces.push({ text: author });
  if (title !== undefined && title.length > 0) pieces.push({ text: title, italic: true });

  switch (entry.type) {
    case "article": {
      const journal = f("journal");
      const volume = f("volume");
      const number = f("number");
      const pages = f("pages");
      const year = f("year");
      let venue = journal ?? "";
      if (volume !== undefined) venue += (venue.length > 0 ? " " : "") + volume;
      if (number !== undefined) venue += `(${number})`;
      if (venue.length > 0) pieces.push({ text: venue });
      if (pages !== undefined) pieces.push({ text: `pp. ${pages}` });
      if (year !== undefined) pieces.push({ text: year });
      break;
    }
    case "book": {
      const publisher = f("publisher");
      const year = f("year");
      if (publisher !== undefined) pieces.push({ text: publisher });
      if (year !== undefined) pieces.push({ text: year });
      break;
    }
    case "inproceedings": {
      const booktitle = f("booktitle");
      const pages = f("pages");
      const year = f("year");
      if (booktitle !== undefined) pieces.push({ text: `In ${booktitle}` });
      if (pages !== undefined) pieces.push({ text: `pp. ${pages}` });
      if (year !== undefined) pieces.push({ text: year });
      break;
    }
    default: {
      const howpublished = f("howpublished");
      const note = f("note");
      const year = f("year");
      if (howpublished !== undefined) pieces.push({ text: howpublished });
      if (note !== undefined) pieces.push({ text: note });
      if (year !== undefined) pieces.push({ text: year });
      break;
    }
  }
  if (pieces.length === 0) pieces.push({ text: entry.key });
  return pieces;
}

function entryParagraph(entry: BibEntry): Block[] {
  const pieces = entryPieces(entry);
  const content: Inline[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (piece === undefined) continue;
    content.push(textInline(piece.text, entry.loc, piece.italic ? ITALIC : DEFAULT_TEXT_STYLE));
    if (!/[.?!]$/.test(piece.text)) content.push(textInline(".", entry.loc));
    if (i < pieces.length - 1) content.push({ kind: "space", style: cloneStyle(DEFAULT_TEXT_STYLE), loc: entry.loc });
  }
  const paragraph: ParagraphBlock = { kind: "paragraph", content, indent: false, loc: entry.loc };
  return [paragraph];
}

const KNOWN_TYPES: ReadonlySet<string> = new Set(["article", "book", "inproceedings", "misc"]);

interface BibEntry {
  /** Lower-cased entry type as written — `"article"`, `"phdthesis"`, ... */
  type: string;
  /** As written. Case-sensitive — BibTeX keys are, and so is citing them here. */
  key: string;
  /** Field name (lower-cased) → value, braces already stripped, `@string`s already expanded. */
  fields: Map<string, string>;
  loc: SourceRef;
}

function resolveBibFileName(name: string, files: BibFiles): string | null {
  for (const candidate of [name, `${name}.bib`]) {
    if (Object.prototype.hasOwnProperty.call(files, candidate)) return candidate;
  }
  return null;
}

function builtinStrings(): Map<string, string> {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const table = new Map<string, string>();
  for (const month of months) {
    table.set(month.slice(0, 3).toLowerCase(), month);
  }
  return table;
}

function resolveCrossrefs(entries: ReadonlyMap<string, BibEntry>, diagnostics: Diagnostic[]): void {
  for (const entry of entries.values()) {
    const crossref = entry.fields.get("crossref");
    if (crossref === undefined) continue;
    const parent = entries.get(crossref);
    if (parent === undefined) {
      diagnostics.push(
        error(
          "undefined-reference",
          entry.loc,
          `@${entry.type}{${entry.key},...} crossref{${crossref}} — no entry "${crossref}" in this .bib`,
          `@${entry.type}`,
        ),
      );
      continue;
    }
    for (const [field, value] of parent.fields) {
      if (!entry.fields.has(field)) entry.fields.set(field, value);
    }
  }
}

interface Scanner {
  text: string;
  i: number;
  line: number;
  column: number;
  file: string;
}

function scannerAt(text: string, file: string): Scanner {
  return { text, i: 0, line: 1, column: 1, file };
}

function eof(s: Scanner): boolean {
  return s.i >= s.text.length;
}

function peek(s: Scanner): string {
  return s.text.charAt(s.i);
}

function here(s: Scanner): SourceRef {
  return { file: s.file, line: s.line, column: s.column };
}

function advance(s: Scanner): string {
  const c = s.text.charAt(s.i);
  s.i++;
  if (c === "\n") {
    s.line++;
    s.column = 1;
  } else {
    s.column++;
  }
  return c;
}

function skipWs(s: Scanner): void {
  while (!eof(s) && /\s/.test(peek(s))) advance(s);
}

function skipToAny(s: Scanner, delims: readonly string[]): void {
  while (!eof(s) && !delims.includes(peek(s))) advance(s);
}

function spendText(ctx: BibContext, length: number): boolean {
  return spend(ctx.budget, Math.max(1, Math.ceil(length / 16)));
}

function readBraced(s: Scanner, ctx: BibContext): string {
  advance(s);
  let depth = 1;
  let out = "";
  while (!eof(s) && depth > 0) {
    const c = advance(s);
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) break;
    }
    out += c;
    if (!spendText(ctx, 1)) return out;
  }
  if (depth > 0) {
    ctx.diagnostics.push(error("syntax", here(s), "unterminated { in a .bib value", "@string"));
  }
  return out;
}

function readQuoted(s: Scanner, ctx: BibContext): string {
  advance(s);
  let depth = 0;
  let out = "";
  while (!eof(s)) {
    const c = peek(s);
    if (c === '"' && depth === 0) {
      advance(s);
      return out;
    }
    if (c === "{") depth++;
    else if (c === "}" && depth > 0) depth--;
    out += advance(s);
    if (!spendText(ctx, 1)) return out;
  }
  ctx.diagnostics.push(error("syntax", here(s), 'unterminated " in a .bib value', "@string"));
  return out;
}

function readValue(s: Scanner, ctx: BibContext, strings: ReadonlyMap<string, string>): string {
  let result = "";
  let sawAny = false;
  for (;;) {
    skipWs(s);
    if (eof(s)) {
      if (!sawAny) ctx.diagnostics.push(error("syntax", here(s), "expected a value, found end of file", "@string"));
      break;
    }
    const c = peek(s);
    let piece: string;
    if (c === "{") {
      piece = readBraced(s, ctx);
    } else if (c === '"') {
      piece = readQuoted(s, ctx);
    } else {
      let token = "";
      while (!eof(s) && !/[\s,}#%)]/.test(peek(s))) token += advance(s);
      if (token.length === 0) {
        ctx.diagnostics.push(
          error("syntax", here(s), 'expected a value: a { }, a " ", a number, or a string name', "@string"),
        );
        break;
      }
      if (/^[0-9]+$/.test(token)) {
        piece = token;
      } else {
        const resolved = strings.get(token.toLowerCase());
        if (resolved === undefined) {
          ctx.diagnostics.push(
            warning(
              "undefined-reference",
              here(s),
              `@string name "${token}" is not defined; treated as empty`,
              "@string",
            ),
          );
          piece = "";
        } else {
          piece = resolved;
        }
      }
    }
    result += piece;
    sawAny = true;
    if (!spendText(ctx, piece.length)) break;
    skipWs(s);
    if (peek(s) === "#") {
      advance(s);
      continue;
    }
    break;
  }
  return result.replace(/[{}]/g, "");
}

function closingFor(open: string): string {
  return open === "(" ? ")" : "}";
}

function readIdentifier(s: Scanner, extra = ""): string {
  let out = "";
  while (!eof(s) && (/[A-Za-z0-9]/.test(peek(s)) || extra.includes(peek(s)))) out += advance(s);
  return out;
}

function parseStringDef(s: Scanner, ctx: BibContext, at: SourceRef, strings: Map<string, string>): void {
  skipWs(s);
  const open = peek(s);
  if (open !== "{" && open !== "(") {
    ctx.diagnostics.push(error("syntax", at, "@string must be followed by { name = value }", "@string"));
    return;
  }
  const close = closingFor(open);
  advance(s);
  skipWs(s);
  const name = readIdentifier(s, "_:.+-");
  if (name.length === 0) {
    ctx.diagnostics.push(error("syntax", at, "@string needs a name", "@string"));
    skipToAny(s, [close]);
    if (!eof(s)) advance(s);
    return;
  }
  skipWs(s);
  if (peek(s) !== "=") {
    ctx.diagnostics.push(error("syntax", at, `@string{${name}} needs = value`, "@string"));
    skipToAny(s, [close]);
    if (!eof(s)) advance(s);
    return;
  }
  advance(s);
  const value = readValue(s, ctx, strings);
  strings.set(name.toLowerCase(), value);
  skipWs(s);
  if (peek(s) === ",") advance(s);
  skipWs(s);
  if (peek(s) === close) {
    advance(s);
  } else {
    ctx.diagnostics.push(error("syntax", here(s), `@string{${name}} is missing its closing ${close}`, "@string"));
    skipToAny(s, [close]);
    if (!eof(s)) advance(s);
  }
}

function consumeBalanced(s: Scanner, ctx: BibContext): void {
  const open = advance(s);
  const close = closingFor(open);
  let depth = 1;
  while (!eof(s) && depth > 0) {
    const c = advance(s);
    if (c === open) depth++;
    else if (c === close) depth--;
    if (!spendText(ctx, 1)) return;
  }
}

function registerEntry(
  entries: Map<string, BibEntry>,
  order: string[],
  entry: BibEntry,
  diagnostics: Diagnostic[],
): void {
  if (entries.has(entry.key)) {
    diagnostics.push(
      warning(
        "duplicate-label",
        entry.loc,
        `bibliography key "${entry.key}" is defined more than once; the first definition is kept`,
        `@${entry.type}`,
      ),
    );
    return;
  }
  entries.set(entry.key, entry);
  order.push(entry.key);
}

function parseEntry(
  s: Scanner,
  ctx: BibContext,
  type: string,
  at: SourceRef,
  strings: Map<string, string>,
  entries: Map<string, BibEntry>,
  order: string[],
): void {
  skipWs(s);
  const open = peek(s);
  if (open !== "{" && open !== "(") {
    ctx.diagnostics.push(
      error("syntax", at, `@${type} must be followed by { or ( — this entry could not be read`, `@${type}`),
    );
    return;
  }
  const close = closingFor(open);
  advance(s);
  skipWs(s);

  let key = "";
  while (!eof(s) && peek(s) !== "," && peek(s) !== close && !/\s/.test(peek(s))) key += advance(s);
  skipWs(s);
  if (key.length === 0) {
    ctx.diagnostics.push(error("syntax", at, `@${type} entry has no citation key`, `@${type}`));
  }

  if (peek(s) === ",") {
    advance(s);
  } else if (peek(s) !== close) {
    ctx.diagnostics.push(error("syntax", at, `@${type}{${key}} — expected , or ${close} after the key`, `@${type}`));
    skipToAny(s, [",", close]);
    if (peek(s) === ",") advance(s);
  }

  const fields = new Map<string, string>();
  while (!eof(s)) {
    if (!spend(ctx.budget)) return;
    skipWs(s);
    if (eof(s)) {
      ctx.diagnostics.push(error("syntax", at, `@${type}{${key}} is missing its closing ${close}`, `@${type}`));
      break;
    }
    if (peek(s) === close) {
      advance(s);
      break;
    }
    if (peek(s) === ",") {
      advance(s);
      continue;
    }
    const fieldAt = here(s);
    const fieldName = readIdentifier(s, "_:.+-");
    if (fieldName.length === 0) {
      ctx.diagnostics.push(
        error("syntax", fieldAt, `@${type}{${key}} — unexpected character in its field list`, `@${type}`),
      );
      advance(s);
      continue;
    }
    skipWs(s);
    if (peek(s) !== "=") {
      ctx.diagnostics.push(
        error("syntax", fieldAt, `@${type}{${key}} — field "${fieldName}" has no = value`, `@${type}`),
      );
      skipToAny(s, [",", close]);
      continue;
    }
    advance(s);
    const value = readValue(s, ctx, strings);
    fields.set(fieldName.toLowerCase(), value);
    skipWs(s);
    if (peek(s) === ",") {
      advance(s);
      continue;
    }
    if (peek(s) === close) {
      advance(s);
      break;
    }
    ctx.diagnostics.push(
      error("syntax", here(s), `@${type}{${key}} — expected , or ${close} after field "${fieldName}"`, `@${type}`),
    );
    skipToAny(s, [",", close]);
  }

  if (key.length === 0) return;

  if (!KNOWN_TYPES.has(type)) {
    ctx.diagnostics.push(
      unsupported(
        at,
        `@${type}`,
        `@${type} is not one of article/book/inproceedings/misc; "${key}" prints with generic formatting`,
      ),
    );
  }
  registerEntry(entries, order, { type, key, fields, loc: at }, ctx.diagnostics);
}

function parseBibText(
  text: string,
  file: string,
  ctx: BibContext,
  strings: Map<string, string>,
  entries: Map<string, BibEntry>,
  order: string[],
): void {
  const s = scannerAt(text, file);
  while (!eof(s)) {
    if (!spend(ctx.budget)) return;
    const before = s.i;
    skipWs(s);
    if (eof(s)) break;
    if (peek(s) !== "@") {
      advance(s);
      continue;
    }
    const at = here(s);
    advance(s);
    const type = readIdentifier(s).toLowerCase();
    if (type.length === 0) {
      ctx.diagnostics.push(error("syntax", at, "`@` with no entry type name after it", "@"));
    } else if (type === "comment") {
      skipWs(s);
      if (peek(s) === "{" || peek(s) === "(") consumeBalanced(s, ctx);
    } else if (type === "preamble") {
      skipWs(s);
      if (peek(s) === "{" || peek(s) === "(") consumeBalanced(s, ctx);
      ctx.diagnostics.push(
        unsupported(at, "@preamble", "a raw TeX preamble string in a .bib file is not interpreted; it changes nothing"),
      );
    } else if (type === "string") {
      parseStringDef(s, ctx, at, strings);
    } else {
      parseEntry(s, ctx, type, at, strings, entries, order);
    }
    if (s.i === before) advance(s);
  }
}
