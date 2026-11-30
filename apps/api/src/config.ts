import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { JUKEBOX_MAX_WAIT_SECONDS, maxUploadBytesFromMb } from "@ebook-reader/shared";

/**
 * Runtime configuration, resolved once from the environment and validated at
 * import time. Unlike the previous "safe defaults" scheme, every variable in
 * the .env contract is now REQUIRED — a missing or malformed value aborts
 * startup with a clear message instead of silently falling back. See
 * .env.example for the full contract.
 *
 * Accounts are atrium's own again (D58): the users table and sessions live in
 * this database, managed by Ward's vendored library (`vendor/ward/`). What is
 * here is where the browser reaches atrium, which the session cookie and the
 * library's same-origin check need. "Sign in with Ward" reads its own five
 * `WARD_OIDC_*` variables in `server.ts`, never here, so a test run cannot pick
 * up the repo-root `.env`'s real issuer by importing this file.
 */

const HERE = dirname(fileURLToPath(import.meta.url)); // apps/api/src (or dist)

/**
 * The API package's directory: the first directory above this file whose
 * `package.json` is named `@ebook-reader/api`.
 *
 * Found by name rather than by counting `..`, because counting is what broke
 * The Knex layering moved this file one level down, into `common/`, and every
 * storage root and the `.env` path silently moved one level with it: the API
 * booted on a brand-new empty database while the real library sat beside it.
 * Walking to the package works from `src` under tsx and from the built `dist`
 * alike, and if a move ever leaves the package behind, startup fails here
 * instead of resolving somewhere new.
 */
function findApiRoot(start: string): string {
  for (let dir = start; ; dir = dirname(dir)) {
    const manifest = resolve(dir, "package.json");
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === "@ebook-reader/api") {
      return dir;
    }
    if (dirname(dir) === dir) {
      throw new Error(
        `config.ts: no @ebook-reader/api package.json above ${start}, so the storage roots and .env cannot be resolved.`,
      );
    }
  }
}

const API_ROOT = findApiRoot(HERE);
const REPO_ROOT = resolve(API_ROOT, "..", "..");

/**
 * Load the single repo-root `.env` into process.env before validating.
 * Best-effort: in production the variables may be injected by the process
 * manager (pm2/systemd) rather than a file, so a missing `.env` is fine — the
 * schema check below is the real gate. Both are exported for the startup log.
 */
export const ENV_FILE = resolve(REPO_ROOT, ".env");
export const ENV_FILE_LOADED = existsSync(ENV_FILE);
if (ENV_FILE_LOADED) {
  process.loadEnvFile(ENV_FILE);
}

/**
 * Every API variable is required. Numbers are coerced from their string env
 * form and must be positive; strings must be non-empty (so `PUBLIC_ORIGIN=`
 * counts as unset). Path overrides (LIBRARY_DATA_DIR/BASE_PATH) are NOT part of
 * this contract — they stay optional below.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive(),
  HOST: z.string().min(1),
  MAX_UPLOAD_MB: z.coerce.number().positive(),
  CONVERT_JOB_TIMEOUT_MS: z.coerce.number().int().positive(),

  /**
   * Atrium's public origin as the browser sees it, no path: `https://example.com`
   * in the deploy, the web dev server's `http://localhost:5173` locally.
   * Required, because two security checks hang off it: the session cookie is
   * `Secure` unless this is plain HTTP on loopback, and a browser `POST` to the
   * auth routes whose `Origin` is anything else is refused (`cross_site`).
   */
  PUBLIC_ORIGIN: z.url(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join(".") || "(env)"}: ${issue.message}`);
  // Fail fast: don't boot a half-configured server. Written to stderr directly
  // (the Fastify logger isn't up yet) and exit non-zero.
  console.error(
    "\n============================================================\n" +
      "  Invalid or missing environment configuration.\n" +
      "  Set these variables (copy .env.example to .env) and retry:\n\n" +
      lines.join("\n") +
      "\n============================================================\n",
  );
  process.exit(1);
}

const env = parsed.data;

export const PORT = env.PORT;
export const HOST = env.HOST;

/** Atrium's public origin, no trailing slash. See the schema note. */
export const PUBLIC_ORIGIN = env.PUBLIC_ORIGIN.replace(/\/+$/, "");

/**
 * The API's prefix **as the browser sees it**, and so the session cookie's
 * `Path`. Caddy and the web dev server both strip it before Fastify sees the
 * request, so no route here carries it, but every request that needs the
 * session must live under it, cover `<img>` and media sources included (they
 * do: `apiUrl()` builds them on `VITE_API_URL`). The same in the deploy and in
 * development (D54), so it is a constant rather than a variable.
 */
export const API_PREFIX = "/atrium-api";

/**
 * Where the web app lives on the shared origin. The library's Ward routes
 * send the browser back here: to the login page after a refused sign-in, to
 * account settings after a link. Matches `BASE_PATH` in the web build.
 */
export const APP_PREFIX = "/atrium";

export const MAX_UPLOAD_MB = env.MAX_UPLOAD_MB;
export const MAX_UPLOAD_BYTES = maxUploadBytesFromMb(MAX_UPLOAD_MB);

/**
 * Ceiling on a library conversion job (D34, the convert work's spec). Defaults to
 * 24 hours in `.env.example`, which looks absurd until you read it as what it
 * is: a **last-resort reaper, not a UX guard**. Nobody waits at the screen for
 * a conversion — the row says `running`, the client polls, and the person goes
 * away. The only job this number has is to stop a wedged `ebook-convert` from
 * pinning a CPU forever; the answer to "this is taking too long" is Cancel
 * (decision 5), which is why the ceiling can afford to be this generous.
 */
export const CONVERT_JOB_TIMEOUT_MS = env.CONVERT_JOB_TIMEOUT_MS;

/**
 * Library storage roots (decisions.md D24/D25). Everything lives under the
 * API package's `data/` (DB) and sibling dirs, resolved from the package
 * itself (`findApiRoot` above) so it's stable regardless of cwd and of where
 * this file sits (dev `tsx` vs built `dist/`).
 * All three are gitignored. Override the base with `LIBRARY_DATA_DIR` (an
 * optional deploy override, not part of the required .env contract).
 */
export const DATA_DIR = process.env.LIBRARY_DATA_DIR
  ? resolve(process.env.LIBRARY_DATA_DIR)
  : resolve(API_ROOT, "data");
export const DB_PATH = resolve(DATA_DIR, "library.db");
/**
 * Original uploaded PDF/EPUB files: `library/<id>.<ext>`.
 *
 * Every storage root (`LIBRARY_DATA_DIR`, `LIBRARY_FILES_DIR`,
 * `THUMBNAILS_DIR`, and the LaTeX editor's `LATEX_PROJECTS_DIR` /
 * `DOCUMENT_VERSIONS_DIR` below) is independently overridable via env, same
 * pattern as `DATA_DIR` above. Redirect them all together to point a
 * test/deploy at a scratch storage root, so a scratch database and scratch
 * files move as one — never redirect the database alone and run against the
 * real files.
 */
export const LIBRARY_FILES_DIR = process.env.LIBRARY_FILES_DIR
  ? resolve(process.env.LIBRARY_FILES_DIR)
  : resolve(API_ROOT, "library");
/** Extracted cover thumbnails: `images/thumbnails/<id>.jpg`. See the note above. */
export const THUMBNAILS_DIR = process.env.THUMBNAILS_DIR
  ? resolve(process.env.THUMBNAILS_DIR)
  : resolve(API_ROOT, "images", "thumbnails");

/**
 * LaTeX project working trees: one directory per project, at
 * `latex/<projectId>/`, holding the `.tex` sources plus any figures and `.bib`
 * files the editor uploaded. This is the **draft** side of the LaTeX editor — live,
 * mutable, never shown in the gallery.
 *
 * It is also the **confinement root** every path-accepting LaTeX route checks
 * against; see `latex-paths.ts`. Nothing may join an untrusted path onto this
 * directory directly.
 */
export const LATEX_PROJECTS_DIR = process.env.LATEX_PROJECTS_DIR
  ? resolve(process.env.LATEX_PROJECTS_DIR)
  : resolve(API_ROOT, "latex");

/**
 * Published version artifacts: the per-version PDF and the
 * zip of the project tree that produced it, at `versions/<versionId>.pdf` and
 * `versions/<versionId>.zip`. These are **immutable** once written — a version
 * is a snapshot — which is what makes them a different root from the mutable
 * draft trees above rather than a subdirectory of them.
 *
 * Both new roots are env-overridable for exactly the reason D39 gives: a
 * storage root that cannot be redirected cannot be tested destructively, which
 * is how the convert work's verification run permanently destroyed one of the owner's
 * books on 2026-08-25. Redirect **all five** roots together at a scratch base
 * when pointing a test or a throwaway deploy somewhere safe — a scratch
 * database next to real files is the precise shape of that accident.
 */
export const DOCUMENT_VERSIONS_DIR = process.env.DOCUMENT_VERSIONS_DIR
  ? resolve(process.env.DOCUMENT_VERSIONS_DIR)
  : resolve(API_ROOT, "versions");

/**
 * Read an OPTIONAL positive-number env override, or fall back to a default.
 *
 * Deliberately not part of the required zod schema above (D29): these are
 * tuning knobs, and demanding them of every deploy would make the contract
 * noisier without making it safer. But "optional" must not mean "silently
 * ignored" — a typo'd `LATEX_TIMEOUT_MS=12O000` (letter O) that quietly fell
 * back to the default would be exactly the silent-fallback behaviour this
 * file's header disowns. So a value that is *present but malformed* is fatal,
 * the same as a malformed required one; only an *absent* value takes the
 * default.
 */
function numericOverride(name: string, fallback: number, integer = false): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) {
    console.error(
      `\n============================================================\n` +
        `  Invalid environment configuration.\n\n` +
        `  - ${name}: expected a positive ${integer ? "integer" : "number"}, got ${JSON.stringify(raw)}\n` +
        `\n  (This variable is optional — unset it to use the default of ${fallback}.)\n` +
        `============================================================\n`,
    );
    process.exit(1);
  }
  return value;
}

/**
 * Wall-clock ceiling on a LaTeX compile route, in ms.
 *
 * This is the **outer backstop, not the real guard**. The typesetting engine is
 * a pure function with a deterministic step budget (D38) — that budget is what
 * actually stops a runaway `\newcommand` recursion, and it stops it at the same
 * point on every machine. This timer only exists for the case the step budget
 * cannot see: the process wedged somewhere outside the engine's step loop.
 *
 * Two minutes is therefore generous on purpose. Shortening it would not make
 * the engine safer, it would only start failing slow-but-legitimate documents
 * on a slow machine, non-deterministically — the one property D38 bought.
 */
export const LATEX_TIMEOUT_MS = numericOverride("LATEX_TIMEOUT_MS", 120_000, true);

/**
 * Ceiling on the compiled PDF a single compile may produce, in MB.
 *
 * A document can be small and its output enormous (a loop emitting pages), so
 * the input caps below do not imply this one. Enforced while the PDF is being
 * written, so the disk cannot fill before anyone notices.
 */
export const LATEX_MAX_OUTPUT_MB = numericOverride("LATEX_MAX_OUTPUT_MB", 25);
export const LATEX_MAX_OUTPUT_BYTES = maxUploadBytesFromMb(LATEX_MAX_OUTPUT_MB);

/**
 * Ceiling on the total on-disk size of one project's working tree, in MB —
 * sources plus every uploaded figure and `.bib`. Checked on each write/upload
 * against the tree's current size, since `MAX_UPLOAD_MB` only bounds a *single*
 * file and a project is an unbounded number of them.
 */
export const LATEX_MAX_PROJECT_MB = numericOverride("LATEX_MAX_PROJECT_MB", 50);
export const LATEX_MAX_PROJECT_BYTES = maxUploadBytesFromMb(LATEX_MAX_PROJECT_MB);

/**
 * Ceiling on one note's save body, in MB. Every autosave carries the
 * whole notebook, every page's strokes, so Fastify's 1 MiB default was a wall a
 * well-used notebook would hit at around 870 strokes, after which every save
 * failed. 16 MiB is roughly fifteen times that once points are rounded at
 * capture.
 */
export const NOTE_MAX_MB = numericOverride("NOTE_MAX_MB", 16);
/** Floored: Fastify refuses a fractional route `bodyLimit` at registration,
 *  which would be a crash on boot for `NOTE_MAX_MB=0.5` (as `MAX_PROJECT_BYTES`). */
export const NOTE_MAX_BYTES = Math.floor(maxUploadBytesFromMb(NOTE_MAX_MB));

/**
 * Atrium's own copy of the Project Gutenberg catalog: a SQLite file with an
 * FTS5 index, rebuilt from Gutenberg's `pg_catalog.csv.gz` (D64). A file of its
 * own beside `library.db`, never a table inside it, so it can be deleted and
 * rebuilt without touching anyone's library. It moves with `LIBRARY_DATA_DIR`.
 */
export const CATALOG_DB_PATH = resolve(DATA_DIR, "catalog.db");

/**
 * Where the catalog feeds and the EPUBs come from, tried in this order: the
 * PGLAF mirror first, then gutenberg.org itself (D64). Each is a base the
 * `cache/epub/...` paths resolve against, and the first also serves the cover
 * images the browser loads. `GUTENBERG_SOURCES` (comma- or space-separated
 * URLs) replaces the list, for another mirror; like `LIBRARY_DATA_DIR` it is an
 * optional override, not part of the required contract, and an entry that is
 * not an http(s) URL stops the boot.
 */
export const GUTENBERG_SOURCES: readonly string[] = gutenbergSources(process.env.GUTENBERG_SOURCES);

function gutenbergSources(raw: string | undefined): string[] {
  const listed = (raw ?? "").split(/[\s,]+/).filter((entry) => entry !== "");
  const sources = listed.length > 0 ? listed : ["https://gutenberg.pglaf.org", "https://www.gutenberg.org"];
  return sources.map((source) => {
    if (!z.url({ protocol: /^https?$/ }).safeParse(source).success) {
      console.error(
        `\n============================================================\n` +
          `  Invalid environment configuration.\n\n` +
          `  - GUTENBERG_SOURCES: ${JSON.stringify(source)} is not an http(s) URL.\n` +
          `\n  (This variable is optional — unset it to use the PGLAF mirror, then gutenberg.org.)\n` +
          `============================================================\n`,
      );
      process.exit(1);
    }
    // One trailing slash, so `cache/epub/...` resolves beneath a base that has a path.
    return source.replace(/\/*$/, "/");
  });
}

/**
 * `AUTH_TRUSTED_PROXIES`, one comma- or space-separated string, as a list: the
 * proxies whose `X-Forwarded-For` the server believes. Ward's library reads the
 * same variable for its sign-in lockout; `server.ts` hands this list to
 * Fastify's `trustProxy`, so the request log shows the client, not the proxy.
 * Blank or unset is an empty list.
 */
export const TRUSTED_PROXIES: readonly string[] = (process.env.AUTH_TRUSTED_PROXIES ?? "")
  .split(/[\s,]+/)
  .filter((entry) => entry !== "");

/**
 * Whether `server.ts` warns that `AUTH_TRUSTED_PROXIES` is unset: when the
 * server listens beyond loopback, as it does in the container (`HOST=0.0.0.0`),
 * a proxy sits in front of it, and without the variable every client shares
 * one sign-in lockout counter. On loopback the dev proxy is local, and the
 * library always trusts loopback.
 */
export const WARN_WITHOUT_TRUSTED_PROXIES = !["127.0.0.1", "::1", "localhost"].includes(HOST);

/**
 * How long a connection may stay silent, in ms (Fastify's `connectionTimeout`).
 * The longest silent answers are a LaTeX compile (up to `LATEX_TIMEOUT_MS`,
 * the route waits for it) and the bot's long poll (up to
 * `JUKEBOX_MAX_WAIT_SECONDS`); half a minute above the longer of the two.
 */
export const CONNECTION_TIMEOUT_MS = Math.max(LATEX_TIMEOUT_MS, JUKEBOX_MAX_WAIT_SECONDS * 1000) + 30_000;

/** Above Caddy's two-minute idle keep-alive to its upstreams, so the proxy closes an idle connection first. */
export const KEEP_ALIVE_TIMEOUT_MS = 125_000;

/**
 * No ceiling on a whole request (Fastify's `requestTimeout`, 0): a 50 MB
 * upload on a slow line, a compile and a publish all run long, and the
 * connection timeout above already ends one that goes silent.
 */
export const REQUEST_TIMEOUT_MS = 0;

/** How long a shutdown may take before the process exits anyway (close-with-grace's delay). */
export const SHUTDOWN_DELAY_MS = 10_000;

/**
 * The seed command's settings: `SEED_USERNAME`, `SEED_PASSWORD` and
 * `SEED_ROLE`, each blank when unset (the command then asks in a terminal).
 * A function, so only the command reads them.
 */
export function loadSeedConfig(): { username: string; password: string; role: string } {
  return {
    username: process.env.SEED_USERNAME?.trim() ?? "",
    password: process.env.SEED_PASSWORD ?? "",
    role: process.env.SEED_ROLE?.trim() ?? "",
  };
}

/** The environment a child process runs with: this process's, plus `extra`. */
export function childProcessEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, ...extra };
}
