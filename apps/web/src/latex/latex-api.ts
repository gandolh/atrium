import {
  documentVersionSchema,
  latexCompileResultSchema,
  latexFileSchema,
  latexProjectSchema,
  libraryBookSchema,
  type DocumentVersion,
  type LatexCompileResult,
  type LatexFile,
  type LatexProject,
  type LibraryBook,
} from "@ebook-reader/shared";
import { z } from "zod";
import { ApiError, apiFetch, apiUrl } from "../lib/api-client";

const latexProjectListSchema = z.array(latexProjectSchema);

export async function fetchLatexProjects(): Promise<LatexProject[]> {
  const res = await apiFetch("/latex");
  return latexProjectListSchema.parse(await res.json());
}

export async function fetchLatexProject(id: string): Promise<LatexProject> {
  const res = await apiFetch(`/latex/${id}`);
  return latexProjectSchema.parse(await res.json());
}

export async function createLatexProject(title: string): Promise<LatexProject> {
  const res = await apiFetch("/latex", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  return latexProjectSchema.parse(await res.json());
}

export async function updateLatexProject(
  id: string,
  fields: { title?: string; entrypoint?: string },
): Promise<LatexProject> {
  const res = await apiFetch(`/latex/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  return latexProjectSchema.parse(await res.json());
}

export async function deleteLatexProject(id: string): Promise<void> {
  await apiFetch(`/latex/${id}`, { method: "DELETE" });
}

const latexFileListSchema = z.array(latexFileSchema);

function encodeProjectPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export async function fetchLatexFiles(projectId: string): Promise<LatexFile[]> {
  const res = await apiFetch(`/latex/${projectId}/files`);
  return latexFileListSchema.parse(await res.json());
}

/** A text with the version the server gave it. An older server names none. */
export interface LatexText {
  text: string;
  version: string | undefined;
}

function versionIn(res: Response): string | undefined {
  return res.headers.get("X-File-Version") ?? undefined;
}

export async function fetchLatexFileText(projectId: string, path: string): Promise<LatexText> {
  const res = await apiFetch(`/latex/${projectId}/files/${encodeProjectPath(path)}`);
  return { text: await res.text(), version: versionIn(res) };
}

async function putLatexFile(
  projectId: string,
  path: string,
  content: string,
  condition: Record<string, string>,
): Promise<{ file: LatexFile; version: string | undefined }> {
  const res = await apiFetch(`/latex/${projectId}/files/${encodeProjectPath(path)}`, {
    method: "PUT",
    headers: { "Content-Type": "text/plain; charset=utf-8", ...condition },
    body: content,
  });
  return { file: latexFileSchema.parse(await res.json()), version: versionIn(res) };
}

const ONLY_IF_NEW = { "If-None-Match": "*" };

export function createLatexFile(projectId: string, path: string) {
  return putLatexFile(projectId, path, "", ONLY_IF_NEW);
}

const fileChangedSchema = z.object({
  error: z.literal("FILE_CHANGED"),
  file: z.object({ text: z.string(), version: z.string() }).nullable(),
});

/** `theirs` is what the server has instead, and null when the file is gone. */
export type LatexSave =
  { ok: true; file: LatexFile; version: string | undefined } | { ok: false; theirs: LatexText | null };

/** `madeFrom` is the version the text was made from, and null when there was no file any more. */
export async function writeLatexFile(
  projectId: string,
  path: string,
  content: string,
  madeFrom: string | null | undefined,
): Promise<LatexSave> {
  const condition: Record<string, string> =
    madeFrom === null ? ONLY_IF_NEW : madeFrom === undefined ? {} : { "If-Match": madeFrom };
  try {
    return { ok: true, ...(await putLatexFile(projectId, path, content, condition)) };
  } catch (error) {
    const refusal = error instanceof ApiError && error.status === 412 ? fileChangedSchema.safeParse(error.body) : null;
    if (!refusal?.success) throw error;
    return { ok: false, theirs: refusal.data.file };
  }
}

export async function deleteLatexFile(projectId: string, path: string): Promise<void> {
  await apiFetch(`/latex/${projectId}/files/${encodeProjectPath(path)}`, { method: "DELETE" });
}

export async function renameLatexFile(projectId: string, from: string, to: string): Promise<LatexFile> {
  const res = await apiFetch(`/latex/${projectId}/rename`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to }),
  });
  return latexFileSchema.parse(await res.json());
}

export async function compileLatexProject(projectId: string): Promise<LatexCompileResult> {
  const res = await apiFetch(`/latex/${projectId}/compile`, { method: "POST" });
  return latexCompileResultSchema.parse(await res.json());
}

const latexCancelResultSchema = z.object({ cancelled: z.boolean() });

export async function cancelLatexProject(projectId: string): Promise<{ cancelled: boolean }> {
  const res = await apiFetch(`/latex/${projectId}/cancel`, { method: "POST" });
  return latexCancelResultSchema.parse(await res.json());
}

function isNotCompiled(error: unknown): boolean {
  return error instanceof ApiError && (error.body as { error?: string } | undefined)?.error === "NOT_COMPILED";
}

export async function fetchLatexCompileLog(projectId: string): Promise<LatexCompileResult | null> {
  try {
    const res = await apiFetch(`/latex/${projectId}/log`);
    return latexCompileResultSchema.parse(await res.json());
  } catch (error) {
    if (isNotCompiled(error)) return null;
    throw error;
  }
}

export async function fetchLatexPdf(projectId: string): Promise<File | null> {
  try {
    const res = await apiFetch(`/latex/${projectId}/pdf`);
    const blob = await res.blob();
    return new File([blob], "preview.pdf", { type: "application/pdf" });
  } catch (error) {
    if (isNotCompiled(error)) return null;
    throw error;
  }
}

export function latexSourceDownloadUrl(projectId: string): string {
  return apiUrl(`/latex/${projectId}/source.zip`).toString();
}

export function latexPdfDownloadUrl(projectId: string): string {
  const url = apiUrl(`/latex/${projectId}/pdf`);
  url.searchParams.set("download", "1");
  return url.toString();
}

const latexPublishResultSchema = z.object({ book: libraryBookSchema, version: documentVersionSchema });
export interface LatexPublishResult {
  book: LibraryBook;
  version: DocumentVersion;
}

export async function publishLatexProject(projectId: string): Promise<LatexPublishResult> {
  const res = await apiFetch(`/latex/${projectId}/publish`, { method: "POST" });
  return latexPublishResultSchema.parse(await res.json());
}

export function latexPublishCompileFailure(error: unknown): LatexCompileResult | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const body = error.body as { error?: string; result?: unknown } | undefined;
  if (body?.error !== "COMPILE_FAILED" || body.result === undefined) return null;
  const parsed = latexCompileResultSchema.safeParse(body.result);
  return parsed.success ? parsed.data : null;
}

export function latexErrorMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (!(error instanceof ApiError)) return fallback;
  const body = error.body as { error?: string; message?: string } | undefined;
  if (typeof body?.message === "string" && body.message.trim()) return body.message;

  switch (body?.error) {
    case "INVALID_PATH":
      return "That path isn't inside this project.";
    case "PROJECT_TOO_LARGE":
      return "This project has reached its size limit. Delete something first.";
    case "FILE_TOO_LARGE":
      return "That file is too big to add to a project.";
    case "ALREADY_EXISTS":
      return "A file already exists at that path.";
    case "NOT_A_FILE":
      return "That's a folder, not a file.";
    case "COMPILE_BUSY":
      return "A compile is already running for this project.";
    default:
      break;
  }

  switch (error.status) {
    case 404:
      return "Not found. It may have been deleted or renamed.";
    case 413:
      return "Too large. This project has hit its size limit.";
    case 415:
      return "The server refused that request. Reload and try again.";
    default:
      return fallback;
  }
}
