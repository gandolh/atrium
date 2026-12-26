import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { JUKEBOX_MAX_WAIT_SECONDS, maxUploadBytesFromMb } from "@ebook-reader/shared";

const HERE = dirname(fileURLToPath(import.meta.url));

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

export const ENV_FILE = resolve(REPO_ROOT, ".env");
export const ENV_FILE_LOADED = existsSync(ENV_FILE);
if (ENV_FILE_LOADED) {
  process.loadEnvFile(ENV_FILE);
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive(),
  HOST: z.string().min(1),
  MAX_UPLOAD_MB: z.coerce.number().positive(),
  CONVERT_JOB_TIMEOUT_MS: z.coerce.number().int().positive(),

  PUBLIC_ORIGIN: z.url(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join(".") || "(env)"}: ${issue.message}`);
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

export const PUBLIC_ORIGIN = env.PUBLIC_ORIGIN.replace(/\/+$/, "");

export const API_PREFIX = "/atrium-api";

export const APP_PREFIX = "/atrium";

export const MAX_UPLOAD_MB = env.MAX_UPLOAD_MB;
export const MAX_UPLOAD_BYTES = maxUploadBytesFromMb(MAX_UPLOAD_MB);

export const CONVERT_JOB_TIMEOUT_MS = env.CONVERT_JOB_TIMEOUT_MS;

export const DATA_DIR = process.env.LIBRARY_DATA_DIR
  ? resolve(process.env.LIBRARY_DATA_DIR)
  : resolve(API_ROOT, "data");
export const DB_PATH = resolve(DATA_DIR, "library.db");
export const LIBRARY_FILES_DIR = process.env.LIBRARY_FILES_DIR
  ? resolve(process.env.LIBRARY_FILES_DIR)
  : resolve(API_ROOT, "library");
export const THUMBNAILS_DIR = process.env.THUMBNAILS_DIR
  ? resolve(process.env.THUMBNAILS_DIR)
  : resolve(API_ROOT, "images", "thumbnails");

export const LATEX_PROJECTS_DIR = process.env.LATEX_PROJECTS_DIR
  ? resolve(process.env.LATEX_PROJECTS_DIR)
  : resolve(API_ROOT, "latex");

export const DOCUMENT_VERSIONS_DIR = process.env.DOCUMENT_VERSIONS_DIR
  ? resolve(process.env.DOCUMENT_VERSIONS_DIR)
  : resolve(API_ROOT, "versions");

export const INBOX_DIR = process.env.INBOX_DIR ? resolve(process.env.INBOX_DIR) : resolve(API_ROOT, "inbox");

export const YTDLP_PATH = process.env.YTDLP_PATH || "yt-dlp";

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

export const LATEX_TIMEOUT_MS = numericOverride("LATEX_TIMEOUT_MS", 120_000, true);

export const LATEX_MAX_OUTPUT_MB = numericOverride("LATEX_MAX_OUTPUT_MB", 25);
export const LATEX_MAX_OUTPUT_BYTES = maxUploadBytesFromMb(LATEX_MAX_OUTPUT_MB);

export const LATEX_MAX_PROJECT_MB = numericOverride("LATEX_MAX_PROJECT_MB", 50);
export const LATEX_MAX_PROJECT_BYTES = maxUploadBytesFromMb(LATEX_MAX_PROJECT_MB);

export const NOTE_MAX_MB = numericOverride("NOTE_MAX_MB", 16);
export const NOTE_MAX_BYTES = Math.floor(maxUploadBytesFromMb(NOTE_MAX_MB));

export const CATALOG_DB_PATH = resolve(DATA_DIR, "catalog.db");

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
    return source.replace(/\/*$/, "/");
  });
}

export const CATALOG_REFRESH_ON = catalogRefreshOn(process.env.CATALOG_REFRESH);

function catalogRefreshOn(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === "" || raw === "on") return true;
  if (raw === "off") return false;
  console.error(
    `\n============================================================\n` +
      `  Invalid environment configuration.\n\n` +
      `  - CATALOG_REFRESH: expected on or off, got ${JSON.stringify(raw)}\n` +
      `\n  (This variable is optional — unset it to keep the Project Gutenberg catalog up to date.)\n` +
      `============================================================\n`,
  );
  process.exit(1);
}

export const TRUSTED_PROXIES: readonly string[] = (process.env.AUTH_TRUSTED_PROXIES ?? "")
  .split(/[\s,]+/)
  .filter((entry) => entry !== "");

export const WARN_WITHOUT_TRUSTED_PROXIES = !["127.0.0.1", "::1", "localhost"].includes(HOST);

export const CONNECTION_TIMEOUT_MS = Math.max(LATEX_TIMEOUT_MS, JUKEBOX_MAX_WAIT_SECONDS * 1000) + 30_000;

export const KEEP_ALIVE_TIMEOUT_MS = 125_000;

export const REQUEST_TIMEOUT_MS = 0;

export const SHUTDOWN_DELAY_MS = 10_000;

export function loadSeedConfig(): { username: string; password: string; role: string } {
  return {
    username: process.env.SEED_USERNAME?.trim() ?? "",
    password: process.env.SEED_PASSWORD ?? "",
    role: process.env.SEED_ROLE?.trim() ?? "",
  };
}

export function childProcessEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, ...extra };
}

export function ytDlpEnv(): NodeJS.ProcessEnv {
  const { PATH, HOME, LANG, LC_ALL, TMPDIR } = process.env;
  return { PATH, HOME, LANG, LC_ALL, TMPDIR };
}
