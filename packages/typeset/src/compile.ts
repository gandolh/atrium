import type { Diagnostic } from "@ebook-reader/shared";
import type { FontProvider } from "./font/handle.ts";
import type { MathRenderer } from "./math/index.ts";
import type { Page } from "./layout/page.ts";
import { buildPages } from "./layout/page.ts";
import type { PageDesign } from "./layout/design.ts";
import { documentDesign } from "./layout/design.ts";
import { buildVerticalList, createLayoutContext } from "./layout/vlist.ts";
import type { Shaper } from "./layout/hlist.ts";
import { createShaper } from "./layout/hlist.ts";
import type { BuildResult } from "./doc/index.ts";
import { buildDocument } from "./doc/index.ts";
import type { Budget } from "./macro/budget.ts";
import { budgetDiagnostic, createBudget } from "./macro/budget.ts";
import { renderPdf } from "./pdf/index.ts";
import { error, hasErrors, internalError, warning, wholeFile } from "./diagnostics.ts";

/**
 * `AbortSignal` without the DOM or Node type libraries. The engine is
 * synchronous, so it only ever *polls* `aborted` between steps — it never
 * subscribes, and it never needs `addEventListener`. A real `AbortSignal`
 * satisfies this structurally.
 */
export interface AbortLike {
  readonly aborted: boolean;
}

export interface CompileOptions {
  /**
   * Maximum number of engine steps — one macro expansion, one node visited,
   * one line-break candidate weighed. A *deterministic* budget rather than a
   * wall clock, because a budget gives the same answer on every machine and a
   * timer does not (D38). Runaway `\newcommand` recursion dies here.
   */
  stepBudget?: number;
  /** Cap on the emitted PDF, so a runaway document cannot fill a disk. */
  maxOutputBytes?: number;
  /** Cap on page count — the other way a runaway loop shows up. */
  maxPages?: number;
  /**
   * Cooperative cancellation, polled at step boundaries. The outer wall-clock
   * backstop lives in the caller's job runner, not in here.
   */
  signal?: AbortLike;
  /**
   * Where faces come from. Injected because the engine performs no I/O: in Node
   * the caller passes the committed Latin Modern set, in a browser whatever it
   * fetched.
   *
   * **Effectively required.** There is no built-in fallback and there cannot be
   * one — a fallback would mean reading a file, which is the thing this engine
   * does not do. Omit it and the compile stops with a `missing-font` error and
   * an empty result, deliberately: silently setting a document in some other
   * face would be wrong output presented as success. It stays optional in the
   * type only so `CompileOptions` has one uniform shape.
   *
   * ```ts
   * import { createLatinModernProvider } from "@ebook-reader/typeset";
   * import { loadLatinModernBytes } from "@ebook-reader/typeset/fonts/node";
   * compile(files, "main.tex", { fonts: createLatinModernProvider(loadLatinModernBytes()) });
   * ```
   */
  fonts?: FontProvider;
  /**
   * Where mathematics is set, for `$…$` and the display environments.
   *
   * **Injected for exactly the reasons `fonts` is**, plus one of its own:
   * `createMathRenderer()` is `async` (MathJax's `init()` loads components and
   * warms its font ranges) and `compile()` is synchronous by design, so
   * construction has to happen outside — once, by the caller — and the built
   * renderer handed in.
   *
   * ```ts
   * import { compile, createMathRenderer } from "@ebook-reader/typeset";
   * const math = await createMathRenderer();            // once, at startup
   * compile(files, "main.tex", { fonts, math });
   * ```
   *
   * Omitting it is free for a document with no mathematics — nothing is built
   * and nothing is loaded. A document that *does* contain mathematics and gets
   * no renderer produces a diagnostic and no PDF, deliberately: silently
   * dropping every formula out of a published document is the failure this
   * whole engine's contract exists to rule out (D38), and it is the failure
   * this option's absence used to cause.
   */
  math?: MathRenderer;
}

/** `CompileOptions` with every default filled in. Later stages take this. */
export interface ResolvedCompileOptions {
  stepBudget: number;
  maxOutputBytes: number;
  maxPages: number;
  signal: AbortLike | null;
  fonts: FontProvider | null;
  math: MathRenderer | null;
}

/**
 * Chosen to be generous for any document a person writes and still fatal for a
 * loop: a 40-page report costs low millions of steps, a runaway macro reaches
 * the budget in under a second.
 */
export const DEFAULT_COMPILE_OPTIONS = {
  stepBudget: 5_000_000,
  maxOutputBytes: 64 * 1024 * 1024,
  maxPages: 2000,
} as const;

export function resolveCompileOptions(opts: CompileOptions = {}): ResolvedCompileOptions {
  return {
    stepBudget: opts.stepBudget ?? DEFAULT_COMPILE_OPTIONS.stepBudget,
    maxOutputBytes: opts.maxOutputBytes ?? DEFAULT_COMPILE_OPTIONS.maxOutputBytes,
    maxPages: opts.maxPages ?? DEFAULT_COMPILE_OPTIONS.maxPages,
    signal: opts.signal ?? null,
    fonts: opts.fonts ?? null,
    math: opts.math ?? null,
  };
}

export interface CompileStats {
  /** Pages in the finished document. */
  pages: number;
  /** Steps actually consumed, against `stepBudget`. */
  steps: number;
  /** Size of `pdf`, or `0` when none was produced. */
  bytes: number;
}

export interface CompileResult {
  /** `null` whenever an error-severity diagnostic was produced. */
  pdf: Uint8Array | null;
  /**
   * The positioned layout `pdf` was emitted from. Golden tests dump this — PDF
   * bytes are not reproducible across runs, and a layout dump is the only thing
   * a human can read a line-breaking change out of. Callers that just want a
   * document ignore it.
   */
  pages: Page[];
  diagnostics: Diagnostic[];
  stats: CompileStats;
}

/** The shape of `compile`. Test harnesses and later stages take one of these. */
export type CompileFn = (files: Record<string, Uint8Array>, entrypoint: string, opts?: CompileOptions) => CompileResult;

/**
 * Turn a LaTeX project into a PDF.
 *
 * `files` is the whole project as an in-memory map — keys are project-relative
 * paths (`main.tex`, `chapters/one.tex`), values are the raw bytes.
 * `entrypoint` names the file to start from and must be a key of `files`.
 *
 * **Two guarantees, both load-bearing, both relied on by callers:**
 *
 * 1. **It never throws.** Every failure — malformed source, an unimplemented
 *    command, an exhausted budget, an outright bug in the engine — comes back
 *    as a `Diagnostic` in the result. A caller may write `const r = compile(…)`
 *    with no `try`. Bugs are caught at this boundary and reported with code
 *    `internal`; that is the only thing the `catch` below is for.
 *
 * 2. **It performs no I/O of its own, and nothing the document says can cause
 *    any.** No file, no socket, no child process, no `eval` is opened by code
 *    under `src/`: every byte the engine reads arrives as an argument to this
 *    function, and `tsconfig.json` withholds the Node types so `fs`, `process`
 *    and `Buffer` cannot even be *named* there — the guarantee is enforced by
 *    the compiler rather than by review. This is the engine's entire security
 *    design (D38) rather than a style preference: `\write18` cannot execute
 *    because no shell escape exists, and `\input{/etc/passwd}` cannot read
 *    anything because there is nothing to read from — `\input` resolves
 *    against `files` or it is a diagnostic. No path, name or byte a document
 *    controls reaches a host API, so path traversal and sandbox escape stop
 *    being engine concerns.
 *
 *    Stated precisely, because the weaker claim is the true one: this is a
 *    guarantee about *first-party* code and about *reachability from the
 *    document*, not a claim that `node:fs` is absent from the module graph.
 *    It is not — `fontkit`, the third-party font parser, imports it. See the
 *    known limitation in `font/fontkit-handle.ts`, which also explains why no
 *    input can reach it.
 *
 * Unsupported LaTeX is never silently skipped: it produces a diagnostic naming
 * the construct, with a file and a line (the loud-failure contract, D38).
 */
export function compile(
  files: Record<string, Uint8Array>,
  entrypoint: string,
  opts: CompileOptions = {},
): CompileResult {
  try {
    // Inside the try, not above it: TypeScript's `= {}` default only fires on
    // `undefined`, so a JS caller — or a deserialised job payload whose options
    // field came back `null` rather than absent — reaches this line with a
    // non-object and throws straight past the never-throws guarantee.
    const resolved = resolveCompileOptions(opts);
    return compileProject(files, entrypoint, resolved);
  } catch (cause) {
    return {
      pdf: null,
      pages: [],
      diagnostics: [internalError(entrypoint, cause)],
      stats: { pages: 0, steps: 0, bytes: 0 },
    };
  }
}

function compileProject(
  files: Record<string, Uint8Array>,
  entrypoint: string,
  opts: ResolvedCompileOptions,
): CompileResult {
  if (!Object.prototype.hasOwnProperty.call(files, entrypoint)) {
    return {
      pdf: null,
      pages: [],
      diagnostics: [error("missing-file", wholeFile(entrypoint), `entrypoint \`${entrypoint}\` is not in the project`)],
      stats: { pages: 0, steps: 0, bytes: 0 },
    };
  }

  const diagnostics: Diagnostic[] = [];
  const build = buildDocument(decodeFiles(files), entrypoint, {
    stepBudget: opts.stepBudget,
    signal: opts.signal,
  });
  for (const d of build.diagnostics) diagnostics.push(d);

  const fonts = opts.fonts;
  if (fonts === null) {
    diagnostics.push(
      error(
        "missing-font",
        wholeFile(entrypoint),
        "no font provider was supplied — pass `fonts` to compile(); the engine reads no files of its own",
      ),
    );
    return { pdf: null, pages: [], diagnostics, stats: { pages: 0, steps: build.steps, bytes: 0 } };
  }

  const budget = createBudget(Math.max(0, opts.stepBudget - build.steps), opts.signal);
  budget.reported = build.steps >= opts.stepBudget || (opts.signal !== null && opts.signal.aborted);
  const design = documentDesign(build.document, entrypoint, diagnostics);
  const shaper = createShaper();

  const laid = layoutDocument(build, design, fonts, shaper, budget, entrypoint, opts, files);
  for (const d of laid.diagnostics) diagnostics.push(d);

  if (budget.stopped && !budget.reported) {
    budget.reported = true;
    diagnostics.push(
      budgetDiagnostic(
        budget,
        wholeFile(entrypoint),
        `while laying out pages; building the document model had already spent ${build.steps} of the ${opts.stepBudget}-step budget`,
      ),
    );
  }

  const steps = build.steps + budget.spent;
  const stats: CompileStats = { pages: laid.pages.length, steps, bytes: 0 };

  if (hasErrors(diagnostics)) {
    return { pdf: null, pages: laid.pages, diagnostics, stats };
  }

  const rendered = renderPdf(laid.pages, {
    file: entrypoint,
    maxOutputBytes: opts.maxOutputBytes,
  });
  for (const d of rendered.diagnostics) diagnostics.push(d);
  stats.bytes = rendered.pdf?.length ?? 0;

  return {
    pdf: hasErrors(diagnostics) ? null : rendered.pdf,
    pages: laid.pages,
    diagnostics,
    stats,
  };
}

const MAX_LAYOUT_PASSES = 3;

interface LaidOutDocument {
  pages: Page[];
  diagnostics: Diagnostic[];
}

function layoutDocument(
  build: BuildResult,
  design: PageDesign,
  fonts: FontProvider,
  shaper: Shaper,
  budget: Budget,
  entrypoint: string,
  opts: ResolvedCompileOptions,
  files: Record<string, Uint8Array>,
): LaidOutDocument {
  let known: ReadonlyMap<string, number> = new Map();
  let referenceDiagnostics: Diagnostic[] = [];
  let final: LaidOutDocument = { pages: [], diagnostics: [] };
  let stable = false;

  for (let pass = 1; pass <= MAX_LAYOUT_PASSES; pass++) {
    const passDiagnostics: Diagnostic[] = [];
    const ctx = createLayoutContext(
      design,
      fonts,
      shaper,
      budget,
      passDiagnostics,
      entrypoint,
      known,
      files,
      opts.math,
    );
    const list = buildVerticalList(build.document, ctx);
    const built = buildPages(list, {
      design,
      footnotes: ctx.footnotes,
      floats: ctx.floats,
      fonts,
      shaper,
      budget,
      diagnostics: passDiagnostics,
      file: entrypoint,
      maxPages: opts.maxPages,
    });
    final = { pages: built.pages, diagnostics: passDiagnostics };

    if (samePages(built.markerPages, known)) {
      stable = true;
      break;
    }
    known = built.markerPages;
    if (budget.stopped) break;
    referenceDiagnostics = build.resolvePageNumbers(known);
  }

  for (const d of referenceDiagnostics) final.diagnostics.push(d);
  if (!stable && !budget.stopped) {
    final.diagnostics.push(
      warning(
        "undefined-reference",
        wholeFile(entrypoint),
        `page numbers were still moving after ${MAX_LAYOUT_PASSES} layout passes; a \\pageref or a table-of-contents entry may name the wrong page`,
      ),
    );
  }
  return final;
}

function samePages(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}

function decodeFiles(files: Record<string, Uint8Array>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const path of Object.keys(files)) out[path] = decodeUtf8(files[path] as Uint8Array);
  return out;
}

const REPLACEMENT = 0xfffd;
const DECODE_CHUNK = 4096;

export function decodeUtf8(bytes: Uint8Array): string {
  const units: number[] = [];
  const parts: string[] = [];
  const emit = (code: number): void => {
    if (code > 0xffff) {
      const v = code - 0x10000;
      units.push(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    } else {
      units.push(code);
    }
    if (units.length >= DECODE_CHUNK) {
      parts.push(String.fromCharCode(...units));
      units.length = 0;
    }
  };

  let i = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;

  while (i < bytes.length) {
    const b0 = bytes[i] as number;
    if (b0 < 0x80) {
      emit(b0);
      i += 1;
      continue;
    }
    let length: number;
    let code: number;
    let lowest: number;
    if (b0 >= 0xc2 && b0 <= 0xdf) {
      length = 2;
      code = b0 & 0x1f;
      lowest = 0x80;
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      length = 3;
      code = b0 & 0x0f;
      lowest = 0x800;
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      length = 4;
      code = b0 & 0x07;
      lowest = 0x10000;
    } else {
      emit(REPLACEMENT);
      i += 1;
      continue;
    }

    let valid = true;
    for (let k = 1; k < length; k++) {
      const b = bytes[i + k];
      if (b === undefined || (b & 0xc0) !== 0x80) {
        valid = false;
        i += k;
        break;
      }
      code = (code << 6) | (b & 0x3f);
    }
    if (!valid) {
      emit(REPLACEMENT);
      continue;
    }
    if (code < lowest || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      emit(REPLACEMENT);
      i += length;
      continue;
    }
    emit(code);
    i += length;
  }

  if (units.length > 0) parts.push(String.fromCharCode(...units));
  return parts.join("");
}
