import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import type { FastifyRequest } from "fastify";
import { kindForFormat, type DocumentVersion, type LatexCompileResult, type LibraryBook } from "@ebook-reader/shared";
import { DOCUMENT_VERSIONS_DIR } from "../../config.js";
import { coverPathFor, filePathFor, versionPdfPathFor, versionZipPathFor } from "../../lib/paths.js";
import { present } from "../../lib/present.js";
import { deleteBook, getBook, insertBook } from "../../db/library-store.js";
import { getProfileProgress, resetProgressOnVersion } from "../../db/profiles-store.js";
import {
  appendDocumentVersion,
  countDocumentVersions,
  deleteDocumentVersion,
  getDocumentVersion,
  getLatestDocumentVersion,
  getLatexProject,
  setLatexPublishedBook,
  type DocumentVersionRow,
  type LatexProjectRow,
} from "../../db/latex-store.js";
import { deleteBookWithArtifacts, toLibraryBook } from "../library/index.js";
import { draftPdfPathFor, startLatexCompile } from "./compile.service.js";
import { pid, toDocumentVersion, uid, writeLibraryArtifacts, zipProjectTree } from "./service.js";

export type PublishOutcome =
  | { kind: "published"; created: boolean; book: LibraryBook; version: DocumentVersion }
  | { kind: "busy"; message: string; runningProjectId: string }
  | { kind: "compile-failed"; message: string; result: LatexCompileResult }
  | { kind: "no-pdf"; message: string }
  | { kind: "tree-truncated"; message: string }
  | { kind: "not-found" }
  | { kind: "raced"; message: string };

export type DeleteVersionOutcome = { kind: "deleted" } | { kind: "no-book" } | { kind: "no-version" };

/**
 * Compiles the project and saves the PDF to the gallery as the next version of its book, making the book on the first
 * save. The version's row and files, and a book made here, are taken back by hand when a later step throws.
 */
export async function publishProject(project: LatexProjectRow, request: FastifyRequest): Promise<PublishOutcome> {
  const started = await startLatexCompile(project, uid(request));
  if (started.kind === "busy") {
    return { kind: "busy", message: started.message, runningProjectId: started.runningProject.id };
  }
  const result = await started.done;
  if (result.status !== "ready") {
    return {
      kind: "compile-failed",
      message:
        "This document does not compile, so there is nothing to save to the gallery. Fix the errors in the log and try again.",
      result,
    };
  }

  let pdfBytes: Buffer;
  try {
    pdfBytes = await readFile(draftPdfPathFor(project.id));
  } catch (err) {
    request.log.error({ err, projectId: project.id }, "publish: compile reported ready with no PDF");
    return { kind: "no-pdf", message: "The compile succeeded but its PDF could not be read. Try compiling again." };
  }

  const now = new Date().toISOString();

  const archive = await zipProjectTree(project.id);
  if (!archive.ok) {
    return { kind: "tree-truncated", message: archive.message };
  }

  const fresh = await getLatexProject(pid(request), project.id);
  if (!fresh) {
    return { kind: "not-found" };
  }

  const existingBook = fresh.published_book_id ? await getBook(fresh.published_book_id) : undefined;
  const bookId = existingBook?.id ?? randomUUID();
  const createdBook = existingBook === undefined;
  if (createdBook) {
    await insertBook({
      id: bookId,
      title: fresh.title,
      author: null,
      format: "pdf",
      size_bytes: pdfBytes.byteLength,
      progress: 0,
      created_at: now,
      last_opened_at: null,
      series: null,
      series_index: null,
      subjects: JSON.stringify([]),
      source: "latex",
      source_id: project.id,
      kind: kindForFormat("pdf"),
      duration_seconds: null,
    });
    if (!(await setLatexPublishedBook(project.id, bookId))) {
      await deleteBook(bookId);
      return {
        kind: "raced",
        message: "Another save of this project to the gallery finished first. Save again to add your version to it.",
      };
    }
  }

  const superseded = createdBook ? undefined : await getLatestDocumentVersion(bookId);

  let version: DocumentVersionRow | undefined;
  try {
    version = await appendDocumentVersion(bookId, now);
    await mkdir(DOCUMENT_VERSIONS_DIR, { recursive: true });
    await writeFile(versionPdfPathFor(version.id), pdfBytes);
    await writeFile(versionZipPathFor(version.id), archive.bytes);
    await writeLibraryArtifacts(bookId, pdfBytes, fresh.title, request);
  } catch (err) {
    if (version !== undefined) {
      await deleteDocumentVersion(version.id);
      await rm(versionPdfPathFor(version.id), { force: true });
      await rm(versionZipPathFor(version.id), { force: true });
    }
    if (createdBook) {
      await deleteBook(bookId);
      await rm(filePathFor(bookId, "pdf"), { force: true });
      await rm(coverPathFor(bookId), { force: true });
    }
    throw err;
  }

  if (superseded) await resetProgressOnVersion(bookId, superseded.id);

  return {
    kind: "published",
    created: createdBook,
    book: toLibraryBook(
      present(await getBook(bookId), "the book just published"),
      (await getProfileProgress(pid(request), bookId)) ?? { progress: 0, locator: null },
    ),
    version: toDocumentVersion(version, pdfBytes.byteLength),
  };
}

/**
 * Deletes one version of a published book, with its files. The book goes with its last version; when the newest one
 * goes, the library file becomes the PDF of the version before it.
 */
export async function deleteVersion(
  bookId: string,
  versionId: string,
  request: FastifyRequest,
): Promise<DeleteVersionOutcome> {
  const book = await getBook(bookId);
  if (!book) return { kind: "no-book" };
  const version = await getDocumentVersion(versionId);
  if (!version || version.book_id !== bookId) {
    return { kind: "no-version" };
  }

  const wasLatest = (await getLatestDocumentVersion(bookId))?.id === version.id;
  // Once the version is gone a place no longer says which one it was in, and its page would count in another.
  await resetProgressOnVersion(bookId, version.id);
  await deleteDocumentVersion(version.id);
  await rm(versionPdfPathFor(version.id), { force: true });
  await rm(versionZipPathFor(version.id), { force: true });

  if ((await countDocumentVersions(bookId)) === 0) {
    await deleteBookWithArtifacts(book, request.log);
    return { kind: "deleted" };
  }

  if (wasLatest) {
    const latest = present(await getLatestDocumentVersion(bookId), "the latest document version");
    try {
      await writeLibraryArtifacts(bookId, await readFile(versionPdfPathFor(latest.id)), book.title, request);
    } catch (err) {
      request.log.warn({ err, bookId }, "version delete: library file could not follow the new newest version");
    }
  }
  return { kind: "deleted" };
}
