import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";
import { kindForFormat, type DocumentVersion, type LatexCompileResult, type LibraryBook } from "@ebook-reader/shared";
import { DOCUMENT_VERSIONS_DIR } from "../../config.js";
import { filePathFor, versionPdfPathFor, versionZipPathFor } from "../../lib/paths.js";
import { present } from "../../lib/present.js";
import { getBook, updatePublishedBook } from "../../db/library-store.js";
import type { NewBookRow } from "../../db/library-types.js";
import {
  getDocumentVersion,
  getLatestDocumentVersion,
  getLatexProject,
  type LatexProjectRow,
} from "../../db/latex-store.js";
import { deleteOneOfSeveralVersions, savePublishedVersion, type SavedVersion } from "../../db/publish-store.js";
import { deleteBookWithArtifacts, toLibraryBook } from "../library/index.js";
import { draftPdfPathFor, startLatexCompile } from "./compile.service.js";
import { toDocumentVersion, writeLibraryCover, writeLibraryFile, zipProjectTree } from "./service.js";

export type PublishOutcome =
  | { kind: "published"; created: boolean; book: LibraryBook; version: DocumentVersion }
  | { kind: "busy"; message: string; runningProjectId: string }
  | { kind: "compile-failed"; message: string; result: LatexCompileResult }
  | { kind: "no-pdf"; message: string }
  | { kind: "tree-truncated"; message: string }
  | { kind: "not-found" }
  | { kind: "raced"; message: string };

export interface PublishCaller {
  accountId: string;
  profileId: string;
  log: FastifyBaseLogger;
}

export type DeleteVersionOutcome = { kind: "deleted" } | { kind: "no-book" } | { kind: "no-version" };

type FileStep = [path: string, run: (path: string) => Promise<void>];

const remove = (path: string) => rm(path, { force: true });

/** Each step on its own: one that fails is handed on with its path, and the next one runs. */
async function runEach(steps: FileStep[], failed: (failure: { err: unknown; path: string }) => void): Promise<void> {
  for (const [path, run] of steps) {
    try {
      await run(path);
    } catch (err) {
      failed({ err, path });
    }
  }
}

/** The library file becomes the PDF of the newest version the database knows. It goes when there is none. */
async function putLibraryFileBack(bookId: string): Promise<void> {
  const newest = await getLatestDocumentVersion(bookId);
  if (newest) await writeLibraryFile(bookId, await readFile(versionPdfPathFor(newest.id)));
  else await remove(filePathFor(bookId, "pdf"));
}

/**
 * Compiles the project and saves the PDF to the gallery as the next version of its book, making the book on the first
 * save. The files are written first, then every row in one transaction. When a step up to there fails, the files are
 * taken back, and once the rows are in nothing can fail the save.
 */
export async function publishProject(project: LatexProjectRow, caller: PublishCaller): Promise<PublishOutcome> {
  const started = await startLatexCompile(project, caller.accountId);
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
    caller.log.error({ err, projectId: project.id }, "publish: compile reported ready with no PDF");
    return { kind: "no-pdf", message: "The compile succeeded but its PDF could not be read. Try compiling again." };
  }

  const now = new Date().toISOString();

  const archive = await zipProjectTree(project.id);
  if (!archive.ok) {
    return { kind: "tree-truncated", message: archive.message };
  }

  const fresh = await getLatexProject(caller.profileId, project.id);
  if (!fresh) {
    return { kind: "not-found" };
  }

  const existingBook = fresh.published_book_id ? await getBook(fresh.published_book_id) : undefined;
  const bookId = existingBook?.id ?? randomUUID();
  const sizeBytes = pdfBytes.byteLength;
  const newBook: NewBookRow | undefined =
    existingBook === undefined
      ? {
          id: bookId,
          title: fresh.title,
          author: null,
          format: "pdf",
          size_bytes: sizeBytes,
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
        }
      : undefined;

  const versionId = randomUUID();
  const versionPdf = versionPdfPathFor(versionId);
  const versionZip = versionZipPathFor(versionId);
  const undo: FileStep[] = [
    [versionPdf, remove],
    [versionZip, remove],
  ];
  const takeFilesBack = () =>
    runEach(undo, (failure) => {
      caller.log.error(failure, "publish: a file of a save that failed could not be taken back");
    });

  let saved: SavedVersion | "raced";
  try {
    await mkdir(DOCUMENT_VERSIONS_DIR, { recursive: true });
    await writeFile(versionPdf, pdfBytes);
    await writeFile(versionZip, archive.bytes);
    await writeLibraryFile(bookId, pdfBytes);
    undo.push([filePathFor(bookId, "pdf"), newBook ? remove : () => putLibraryFileBack(bookId)]);
    saved = await savePublishedVersion({
      versionId,
      bookId,
      newBook,
      projectId: project.id,
      profileId: caller.profileId,
      title: fresh.title,
      sizeBytes,
      now,
    });
  } catch (err) {
    await takeFilesBack();
    throw err;
  }
  if (saved === "raced") {
    await takeFilesBack();
    return {
      kind: "raced",
      message: "Another save of this project to the gallery finished first. Save again to add your version to it.",
    };
  }
  await writeLibraryCover(bookId, pdfBytes, fresh.title, caller.log);

  return {
    kind: "published",
    created: newBook !== undefined,
    book: toLibraryBook(saved.book, saved.place ?? { progress: 0, locator: null }),
    version: toDocumentVersion(saved.version, sizeBytes),
  };
}

/**
 * Deletes one version of a published book, with its files. Deleting the only one is deleting the book. When the newest
 * one goes, the library file becomes the PDF of the version before it. A file that can't be removed is logged and
 * stays: no row names it.
 */
export async function deleteVersion(
  bookId: string,
  versionId: string,
  log: FastifyBaseLogger,
): Promise<DeleteVersionOutcome> {
  const book = await getBook(bookId);
  if (!book) return { kind: "no-book" };
  const version = await getDocumentVersion(versionId);
  if (!version || version.book_id !== bookId) {
    return { kind: "no-version" };
  }

  const wasLatest = (await getLatestDocumentVersion(bookId))?.id === version.id;
  if (!(await deleteOneOfSeveralVersions(version))) {
    await deleteBookWithArtifacts(book, log);
    return { kind: "deleted" };
  }

  await runEach(
    [
      [versionPdfPathFor(version.id), remove],
      [versionZipPathFor(version.id), remove],
    ],
    (failure) => {
      log.warn(failure, "version delete: a file of the version could not be removed");
    },
  );

  if (wasLatest) {
    try {
      const latest = present(await getLatestDocumentVersion(bookId), "the latest document version");
      const pdfBytes = await readFile(versionPdfPathFor(latest.id));
      await writeLibraryFile(bookId, pdfBytes);
      await updatePublishedBook(bookId, book.title, pdfBytes.byteLength);
      await writeLibraryCover(bookId, pdfBytes, book.title, log);
    } catch (err) {
      log.warn({ err, bookId }, "version delete: library file could not follow the new newest version");
    }
  }
  return { kind: "deleted" };
}
