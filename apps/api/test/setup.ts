import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

export const SCRATCH = mkdtempSync(join(tmpdir(), "atrium-api-test-"));
process.on("exit", () => {
  rmSync(SCRATCH, { recursive: true, force: true });
});

const ROOTS = {
  LIBRARY_DATA_DIR: "data",
  LIBRARY_FILES_DIR: "library",
  THUMBNAILS_DIR: "images/thumbnails",
  LATEX_PROJECTS_DIR: "latex",
  DOCUMENT_VERSIONS_DIR: "versions",
  INBOX_DIR: "inbox",
} as const;

for (const [name, sub] of Object.entries(ROOTS)) {
  process.env[name] = join(SCRATCH, sub);
}

Object.assign(process.env, {
  PORT: "3999",
  HOST: "127.0.0.1",
  MAX_UPLOAD_MB: "50",
  CONVERT_JOB_TIMEOUT_MS: "60000",
  PUBLIC_ORIGIN: "http://localhost:5173",
  CATALOG_REFRESH: "on",
  YTDLP_PATH: fileURLToPath(new URL("./fixtures/fake-yt-dlp.ts", import.meta.url)),
});

const config = await import("../src/config.js");
const resolved = {
  DATA_DIR: config.DATA_DIR,
  DB_PATH: config.DB_PATH,
  CATALOG_DB_PATH: config.CATALOG_DB_PATH,
  LIBRARY_FILES_DIR: config.LIBRARY_FILES_DIR,
  THUMBNAILS_DIR: config.THUMBNAILS_DIR,
  LATEX_PROJECTS_DIR: config.LATEX_PROJECTS_DIR,
  DOCUMENT_VERSIONS_DIR: config.DOCUMENT_VERSIONS_DIR,
  INBOX_DIR: config.INBOX_DIR,
};
const escaped = Object.entries(resolved).filter(([, path]) => {
  const rel = relative(SCRATCH, path);
  return rel === "" || rel.startsWith("..") || isAbsolute(rel);
});
if (escaped.length > 0) {
  throw new Error(
    `test/setup.ts: refusing to run. These storage roots resolve outside the scratch directory ${SCRATCH}:\n` +
      escaped.map(([name, path]) => `  ${name} = ${path}`).join("\n"),
  );
}
