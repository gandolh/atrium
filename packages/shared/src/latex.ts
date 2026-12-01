import { z } from "zod";

/**
 * LaTeX diagnostic contract (D38) — the one shape the typesetting
 * engine, the compile route and the editor UI all agree on. Lives in shared
 * (not in `packages/typeset`) because it crosses the wire: the engine produces
 * these, the API serialises them, apps/web renders them (D11).
 *
 * Everything here is JSON-serialisable by construction — no Dates, no Maps, no
 * classes — so a diagnostic survives `JSON.stringify` on the way out of the
 * compile job and `JSON.parse` on the way into the editor unchanged.
 */

export const DIAGNOSTIC_SEVERITIES = ["error", "warning", "info"] as const;
export const diagnosticSeveritySchema = z.enum(DIAGNOSTIC_SEVERITIES);
export type DiagnosticSeverity = z.infer<typeof diagnosticSeveritySchema>;

/**
 * The closed set of machine-readable diagnostic codes. Closed on purpose: the
 * editor branches on these (an `unsupported` gets a "not in the supported
 * subset" affordance, an `undefined-reference` does not), and an exhaustive
 * union makes a missing branch a typecheck error rather than a silent default.
 * A new engine chunk that needs a new code adds it here, in one line.
 *
 * The distinction that carries D38's loud-failure contract:
 * - `unsupported` — real LaTeX that Atrium's engine deliberately does not
 *   implement. This is the first-class case: it must be *produced*, never
 *   swallowed, so a document never renders quietly wrong.
 * - `undefined-command` — not LaTeX at all (a typo, or a macro never defined).
 */
export const DIAGNOSTIC_CODES = [
  "syntax",
  "unsupported",
  "undefined-command",
  "undefined-environment",
  "undefined-reference",
  "duplicate-label",
  "missing-file",
  "missing-font",
  "overfull-box",
  "underfull-box",
  "budget-exceeded",
  "limit-exceeded",
  "stopped",
  "internal",
] as const;
export const diagnosticCodeSchema = z.enum(DIAGNOSTIC_CODES);
export type DiagnosticCode = z.infer<typeof diagnosticCodeSchema>;

export const diagnosticSchema = z.object({
  file: z.string(),
  line: z.number().int().nonnegative(),
  column: z.number().int().positive().optional(),
  severity: diagnosticSeveritySchema,
  message: z.string(),
  code: diagnosticCodeSchema.optional(),
  construct: z.string().optional(),
});
export type Diagnostic = z.infer<typeof diagnosticSchema>;

/**
 * LaTeX project, file, compile-result and version contracts (D38,
 * D39) — the wire shapes for `/latex`, sibling to the `Diagnostic` contract
 * above. Same rule as everywhere else in this package: these are what the API
 * sends and the client renders, not the SQLite row shape. In particular there
 * are **no path fields anywhere below** — a draft's files live on disk under
 * its project id and a version's PDF/zip are derived from its id via
 * `paths.ts` (D39), so a path is never something the wire needs to carry.
 */

/**
 * Where a project sits in the compile machine. Deliberately the same
 * vocabulary as `CONVERT_STATUSES` (`library-book.ts`) so the two job kinds
 * read consistently: `none` before the first compile, `running` while one is
 * in flight, `ready` once a PDF exists and opens, `failed` with a reason on
 * the project.
 *
 * No `poor` here — that status is specifically about a converted book's OCR
 * quality, which has no compile-side equivalent: a LaTeX compile with
 * warnings is still `ready` (the diagnostics panel is where warnings show),
 * and only an error-severity diagnostic makes it `failed`.
 */
export const COMPILE_STATUSES = ["none", "running", "ready", "failed"] as const;
export const compileStatusSchema = z.enum(COMPILE_STATUSES);
export type CompileStatus = z.infer<typeof compileStatusSchema>;

/** A LaTeX project (the draft) as seen by the client — `/latex` list and detail. */
export const latexProjectSchema = z.object({
  id: z.string(),
  title: z.string(),
  entrypoint: z.string().default("main.tex"),
  compileStatus: compileStatusSchema,
  publishedBookId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LatexProject = z.infer<typeof latexProjectSchema>;

/** One file within a project's tree, as listed in the editor's file tree. */
export const latexFileSchema = z.object({
  path: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  updatedAt: z.string(),
});
export type LatexFile = z.infer<typeof latexFileSchema>;

/**
 * The outcome of one compile — what `POST /latex/:id/compile` returns and
 * `GET /latex/:id/log` re-serves. `status` only ever lands on `ready` or
 * `failed` here (a result is by definition of a compile that finished), kept
 * as the full `CompileStatus` union rather than a two-value type so the panel
 * and the project row can share one switch.
 */
export const latexCompileResultSchema = z.object({
  status: compileStatusSchema,
  log: z.string(),
  diagnostics: z.array(diagnosticSchema),
});
export type LatexCompileResult = z.infer<typeof latexCompileResultSchema>;

/**
 * One publish of a project (decision 8). Versions accumulate on the
 * **library book** the project publishes to; this is the version-picker row,
 * not the project itself. No path fields (D39) — the PDF and the project zip
 * are derived from `id` via `paths.ts`, fetched through
 * `GET /library/:id/file?version=<id>`.
 */
export const documentVersionSchema = z.object({
  id: z.string(),
  versionNo: z.number().int().positive(),
  publishedAt: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});
export type DocumentVersion = z.infer<typeof documentVersionSchema>;
