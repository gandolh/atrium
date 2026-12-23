import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  utimes,
  writeFile,
  type FileHandle,
} from "node:fs/promises";
import { dirname, extname, join, relative, sep } from "node:path";
import AdmZip from "adm-zip";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  latexFileSchema,
  latexProjectSchema,
  type DocumentVersion,
  type LatexFile,
  type LatexProject,
} from "@ebook-reader/shared";
import { LATEX_MAX_PROJECT_BYTES, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../../config.js";
import { coverPathFor, filePathFor, projectDirFor, versionPdfPathFor } from "../../lib/paths.js";
import { extractMeta } from "../library/index.js";
import { updatePublishedBook } from "../../db/library-store.js";
import { isBuildArtifactPath, latexBuildDirFor, writeAtomic } from "./compile.service.js";
import { confineProjectPath, type ConfinedPath } from "./latex-paths.js";
import { getLatexProject, type DocumentVersionRow, type LatexProjectRow } from "../../db/latex-store.js";
import { present } from "../../lib/present.js";

export function toLatexProject(row: LatexProjectRow): LatexProject {
  return {
    id: row.id,
    title: row.title,
    entrypoint: row.entrypoint,
    compileStatus: row.compile_status,
    publishedBookId: row.published_book_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const latexProjectListSchema = z.array(latexProjectSchema);
export const latexFileListSchema = z.array(latexFileSchema);

export const MAX_PROJECT_BYTES = Math.floor(LATEX_MAX_PROJECT_BYTES);

const TITLE_MAX = 200;

export const createProjectSchema = z.object({
  title: z.string().max(TITLE_MAX).optional(),
  entrypoint: z.string().max(1024).optional(),
});

export const updateProjectSchema = z
  .object({
    title: z.string().min(1).max(TITLE_MAX).optional(),
    entrypoint: z.string().max(1024).optional(),
  })
  .refine((v) => v.title !== undefined || v.entrypoint !== undefined, {
    message: "Provide at least one of `title` or `entrypoint`.",
  });

export const renameSchema = z.object({
  from: z.string().max(1024),
  to: z.string().max(1024),
});

export function bodyToContent(body: unknown): string | null {
  if (typeof body === "string") return body;
  if (typeof body === "object" && body !== null) {
    const content = (body as { content?: unknown }).content;
    if (typeof content === "string") return content;
  }
  return null;
}

export const HELLO_WORLD_TEX = `\\documentclass{article}

\\begin{document}

\\section{Welcome}

This is a new Atrium project. Everything you see here is set by Atrium's own
typesetting engine, which runs on the server and needs no LaTeX installation:
edit the source on the left, press Compile, and the PDF on the right is rebuilt
from these words.

You can split a document across several files and add figures and bibliography
files from the file tree. The file compiled as the document root is the
project's \\emph{entrypoint}, which starts out as this file.

\\section{What you can write today}

The engine implements a subset of LaTeX and it is honest about the edges: a
command it does not implement is reported as \\textbf{unsupported} in the log
rather than quietly typeset as something else. Working now:

\\begin{itemize}
  \\item Paragraphs of prose, broken into lines and hyphenated the way \\TeX{}
        does it, one paragraph at a time.
  \\item Sections, subsections and their numbering.
  \\item Bold, italic and emphasis.
  \\item Bulleted and numbered lists, including nested ones.
\\end{itemize}

Delete all of this and start writing.

\\end{document}
`;

const MAX_TREE_DEPTH = 32;
const MAX_TREE_FILES = 5_000;

const MAX_PATH_SEGMENTS = MAX_TREE_DEPTH + 1;

type TreeTruncation = { reason: "depth" | "count"; at: string };

interface ProjectTreeWalk {
  files: LatexFile[];
  truncated: TreeTruncation | null;
}

function truncationMessage(t: TreeTruncation): string {
  return t.reason === "depth"
    ? `A directory in this project is nested more than ${MAX_TREE_DEPTH} levels deep (at \`${t.at}\`), so its contents cannot be counted towards the project's size or included in a version saved to the gallery. Move those files closer to the project root.`
    : `This project has more than ${MAX_TREE_FILES} files, so the rest cannot be counted towards its size or included in a version saved to the gallery. Delete some files first.`;
}

export async function walkProjectTree(projectId: string): Promise<ProjectTreeWalk> {
  const root = projectDirFor(projectId);
  const out: LatexFile[] = [];
  let truncated: TreeTruncation | null = null;

  let full = false;

  const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
    if (full) return;
    if (depth > MAX_TREE_DEPTH) {
      truncated ??= { reason: "depth", at: prefix };
      return;
    }
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (full) return;
      const relativePath = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (isBuildArtifactPath(relativePath)) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), relativePath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      if (out.length >= MAX_TREE_FILES) {
        full = true;
        truncated ??= { reason: "count", at: relativePath };
        return;
      }
      try {
        const info = await stat(join(dir, entry.name));
        out.push({
          path: relativePath,
          sizeBytes: info.size,
          updatedAt: new Date(info.mtimeMs).toISOString(),
        });
      } catch {
        // Raced with a delete. Not in the listing, which is correct.
      }
    }
  };

  await walk(root, "", 0);
  return { files: out, truncated };
}

export async function listProjectFiles(projectId: string): Promise<LatexFile[]> {
  return (await walkProjectTree(projectId)).files;
}

export function totalBytes(files: LatexFile[]): number {
  return files.reduce((sum, f) => sum + f.sizeBytes, 0);
}

export async function pruneEmptyDirs(projectId: string, absoluteFile: string): Promise<void> {
  const root = projectDirFor(projectId);
  let dir = dirname(absoluteFile);
  for (let i = 0; i < MAX_TREE_DEPTH; i++) {
    const rel = relative(root, dir);
    if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`)) return;
    try {
      await rmdir(dir);
    } catch {
      return;
    }
    dir = dirname(dir);
  }
}

const TEXT_EXTENSIONS = new Set(["tex", "bib", "cls", "sty", "bst", "txt", "md", "csv", "json", "log", "yml", "yaml"]);
const BINARY_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
};

export function contentTypeFor(relativePath: string): string {
  const ext = extname(relativePath).slice(1).toLowerCase();
  if (TEXT_EXTENSIONS.has(ext)) return "text/plain; charset=utf-8";
  return BINARY_CONTENT_TYPES[ext] ?? "application/octet-stream";
}

interface FileInfo {
  size: number;
  mtimeMs: number;
}

export function fileVersion(info: FileInfo): string {
  return `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
}

export async function sendFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: string | FileHandle,
  info: FileInfo,
  contentType: string,
) {
  const etag = fileVersion(info);
  reply.header("Cache-Control", "private, no-cache").header("ETag", etag).header("X-Content-Type-Options", "nosniff");
  if (request.headers["if-none-match"] === etag) {
    if (typeof file !== "string") await file.close();
    return reply.status(304).send();
  }
  reply.header("Content-Type", contentType).header("Content-Length", String(info.size));
  return reply.send(typeof file === "string" ? createReadStream(file) : file.createReadStream());
}

// A save puts a new file in the old one's place, so what is read through one handle is one version of it.
export async function openStoredFile(path: string): Promise<{ handle: FileHandle; info: FileInfo } | null> {
  const handle = await open(path, "r").catch(() => null);
  if (!handle) return null;
  const info = await handle.stat();
  if (info.isFile()) return { handle, info };
  await handle.close();
  return null;
}

const turns = new Map<string, Promise<unknown>>();

export async function inTurn<T>(path: string, work: () => Promise<T>): Promise<T> {
  const run = (turns.get(path) ?? Promise.resolve()).then(work);
  const turn = run.catch(() => undefined);
  turns.set(path, turn);
  try {
    return await run;
  } finally {
    if (turns.get(path) === turn) turns.delete(path);
  }
}

export const fileChangedSchema = z.object({
  error: z.literal("FILE_CHANGED"),
  message: z.string(),
  file: z.object({ version: z.string(), text: z.string() }).nullable(),
});

/** What a save expects to find: a version, no file yet, or whatever is there. */
export type ExpectedFile = { version: string } | "none" | "any";

type SavedFile =
  | { ok: true; created: boolean; version: string; file: LatexFile }
  | { ok: false; current: { version: string; text: string } | null };

export async function saveProjectFile(
  projectId: string,
  { relativePath, absolutePath }: { relativePath: string; absolutePath: string },
  content: string,
  expected: ExpectedFile,
): Promise<SavedFile> {
  return inTurn(absolutePath, async () => {
    const stored = await openStoredFile(absolutePath);
    try {
      const version = stored ? fileVersion(stored.info) : null;
      if (expected !== "any" && version !== (expected === "none" ? null : expected.version)) {
        const text = await stored?.handle.readFile("utf8");
        return { ok: false, current: version === null || text === undefined ? null : { version, text } };
      }
    } finally {
      await stored?.handle.close();
    }

    // Written among the compiler's files: a compile, a zip or the list of files would take one beside the real file for
    // a file of the project.
    const staged = join(latexBuildDirFor(projectId), `save-${randomUUID()}`);
    await mkdir(dirname(staged), { recursive: true });
    await mkdir(dirname(absolutePath), { recursive: true });
    try {
      await writeFile(staged, content, "utf8");
      let info = await stat(staged);
      if (stored && Math.floor(info.mtimeMs) <= Math.floor(stored.info.mtimeMs)) {
        const later = (Math.floor(stored.info.mtimeMs) + 1.5) / 1000;
        await utimes(staged, later, later);
        info = await stat(staged);
      }
      await rename(staged, absolutePath);
      const file = { path: relativePath, sizeBytes: info.size, updatedAt: new Date(info.mtimeMs).toISOString() };
      return { ok: true, created: stored === null, version: fileVersion(info), file };
    } catch (cause) {
      await rm(staged, { force: true }).catch(() => {});
      throw cause;
    }
  });
}

export const pid = (request: FastifyRequest): string =>
  present(request.authProfile, "the profile the guard resolved").id;
export const uid = (request: FastifyRequest): string => present(request.auth, "the session the guard resolved").user.id;

export async function requireProject(request: FastifyRequest, reply: FastifyReply): Promise<LatexProjectRow | null> {
  const { id } = request.params as { id?: string };
  const row = id ? await getLatexProject(pid(request), id) : undefined;
  if (!row) {
    void reply.status(404).send({ error: "NOT_FOUND" });
    return null;
  }
  return row;
}

export async function confinedOr400(
  reply: FastifyReply,
  projectId: string,
  untrustedPath: string,
  field: string,
  refuseArtifacts = true,
): Promise<Extract<ConfinedPath, { ok: true }> | null> {
  const confined = await confineProjectPath(projectId, untrustedPath);
  if (!confined.ok) {
    void reply.status(400).send({ error: "INVALID_PATH", field, reason: confined.reason, message: confined.message });
    return null;
  }
  if (refuseArtifacts && isBuildArtifactPath(confined.relativePath)) {
    void reply.status(400).send({
      error: "INVALID_PATH",
      field,
      reason: "build-artifact",
      message: "That path belongs to the compiler's output directory and is not a project file.",
    });
    return null;
  }
  return confined;
}

export function refuseUnaccountablePath(reply: FastifyReply, relativePath: string, field: string): boolean {
  if (relativePath.split("/").length <= MAX_PATH_SEGMENTS) return false;
  void reply.status(400).send({
    error: "INVALID_PATH",
    field,
    reason: "too-deep",
    message: `That path nests more than ${MAX_TREE_DEPTH} directories deep. Files that deep cannot be counted towards the project's size limit or included in a version saved to the gallery, so they are not accepted.`,
  });
  return true;
}

export async function accountedFilesOr409(reply: FastifyReply, projectId: string): Promise<LatexFile[] | null> {
  const walked = await walkProjectTree(projectId);
  if (walked.truncated !== null) {
    void reply.status(409).send({
      error: "PROJECT_TREE_TRUNCATED",
      reason: walked.truncated.reason,
      message: truncationMessage(walked.truncated),
    });
    return null;
  }
  return walked.files;
}

export function toDocumentVersion(row: DocumentVersionRow, sizeBytes: number): DocumentVersion {
  return {
    id: row.id,
    versionNo: row.version_no,
    publishedAt: row.published_at,
    sizeBytes,
  };
}

export async function versionToWire(row: DocumentVersionRow): Promise<DocumentVersion> {
  let sizeBytes = 0;
  try {
    sizeBytes = (await stat(versionPdfPathFor(row.id))).size;
  } catch {
    // Missing artifact — see above.
  }
  return toDocumentVersion(row, sizeBytes);
}

type ProjectArchive = { ok: true; bytes: Buffer } | { ok: false; message: string };

export async function zipProjectTree(projectId: string): Promise<ProjectArchive> {
  const root = projectDirFor(projectId);
  const walked = await walkProjectTree(projectId);
  if (walked.truncated !== null) {
    return { ok: false, message: truncationMessage(walked.truncated) };
  }
  const zip = new AdmZip();
  for (const file of walked.files) {
    zip.addFile(file.path, await readFile(join(root, file.path)));
  }
  return { ok: true, bytes: zip.toBuffer() };
}

export async function writeLibraryArtifacts(
  bookId: string,
  pdfBytes: Buffer,
  fallbackTitle: string,
  request: FastifyRequest,
): Promise<void> {
  await mkdir(LIBRARY_FILES_DIR, { recursive: true });
  await writeAtomic(filePathFor(bookId, "pdf"), pdfBytes);
  await updatePublishedBook(bookId, fallbackTitle, pdfBytes.byteLength);
  try {
    const meta = await extractMeta(pdfBytes, "pdf", `${fallbackTitle}.pdf`);
    if (meta.cover) {
      await mkdir(THUMBNAILS_DIR, { recursive: true });
      await writeAtomic(coverPathFor(bookId), meta.cover);
    }
  } catch (err) {
    request.log.warn({ err, bookId }, "publish: cover extraction failed");
  }
}
