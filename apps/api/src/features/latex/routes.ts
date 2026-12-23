import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { lstat, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import {
  documentVersionSchema,
  kindForFormat,
  libraryBookSchema,
  latexCompileResultSchema,
  latexFileSchema,
  latexProjectSchema,
} from "@ebook-reader/shared";
import { DOCUMENT_VERSIONS_DIR } from "../../config.js";
import { attachmentDisposition } from "../../lib/content-disposition.js";
import { coverPathFor, filePathFor, projectDirFor, versionPdfPathFor, versionZipPathFor } from "../../lib/paths.js";
import { toLibraryBook } from "../library/index.js";
import { deleteBook, getBook, insertBook } from "../../db/library-store.js";
import { deleteBookWithArtifacts } from "../library/index.js";
import { getProfileProgress, resetProgressOnVersion } from "../../db/profiles-store.js";
import {
  cancelAndSettleLatexCompile,
  draftPdfPathFor,
  isBuildArtifactPath,
  readLatexCompileResult,
  runningLatexCompileInProcess,
  startLatexCompile,
} from "./compile.service.js";
import {
  appendDocumentVersion,
  countDocumentVersions,
  deleteDocumentVersion,
  deleteLatexProject,
  getDocumentVersion,
  getLatestDocumentVersion,
  getLatexProject,
  getRunningLatexCompile,
  insertLatexProject,
  listDocumentVersions,
  listLatexProjects,
  setLatexPublishedBook,
  touchLatexProject,
  updateLatexProject,
  type DocumentVersionRow,
  type LatexProjectRow,
} from "../../db/latex-store.js";
import {
  HELLO_WORLD_TEX,
  MAX_PROJECT_BYTES,
  accountedFilesOr409,
  bodyToContent,
  confinedOr400,
  contentTypeFor,
  createProjectSchema,
  fileChangedSchema,
  fileVersion,
  inTurn,
  latexFileListSchema,
  latexProjectListSchema,
  listProjectFiles,
  openStoredFile,
  pid,
  pruneEmptyDirs,
  refuseUnaccountablePath,
  renameSchema,
  requireProject,
  saveProjectFile,
  sendFile,
  toDocumentVersion,
  toLatexProject,
  totalBytes,
  uid,
  updateProjectSchema,
  versionToWire,
  writeLibraryArtifacts,
  zipProjectTree,
  type ExpectedFile,
} from "./service.js";
import { removeProjectTree } from "./project-tree.service.js";
import { present } from "../../lib/present.js";
import { errorBody } from "../../plugins/errors.js";

const idParams = z.object({ id: z.string() });
const fileParams = z.object({ id: z.string(), "*": z.string() });
const cancelSchema = z.object({ cancelled: z.boolean() });
const publishedSchema = z.object({ book: libraryBookSchema, version: documentVersionSchema });
const compileFailedSchema = z.object({ error: z.string(), message: z.string(), result: latexCompileResultSchema });
const versionListSchema = z.object({
  versions: z.array(documentVersionSchema),
  currentVersionId: z.string().nullable(),
});

export const latexRoutes: FastifyPluginAsyncZod = async (app) => {
  const wildcard = (request: FastifyRequest): string => (request.params as Record<string, string>)["*"] ?? "";

  app.get("/latex", { schema: { response: { 200: latexProjectListSchema } } }, async (request) => {
    return (await listLatexProjects(pid(request))).map(toLatexProject);
  });

  app.post(
    "/latex",
    { schema: { body: createProjectSchema.nullish(), response: { 201: latexProjectSchema, 400: errorBody } } },
    async (request, reply) => {
      const body = request.body ?? {};

      const id = randomUUID();
      let entrypoint = "main.tex";
      if (body.entrypoint !== undefined) {
        const confined = await confinedOr400(reply, id, body.entrypoint, "entrypoint");
        if (!confined) return reply;
        entrypoint = confined.relativePath;
      }

      const seedPath = join(projectDirFor(id), entrypoint);
      await mkdir(dirname(seedPath), { recursive: true });
      await writeFile(seedPath, HELLO_WORLD_TEX, "utf8");

      const now = new Date().toISOString();
      const row: LatexProjectRow = {
        id,
        profile_id: pid(request),
        title: body.title?.trim() || "Untitled project",
        entrypoint,
        compile_status: "none",
        published_book_id: null,
        created_at: now,
        updated_at: now,
      };
      await insertLatexProject(row);
      return reply.status(201).send(toLatexProject(row));
    },
  );

  app.get(
    "/latex/:id",
    { schema: { params: idParams, response: { 200: latexProjectSchema, 404: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      return reply.send(toLatexProject(project));
    },
  );

  app.patch(
    "/latex/:id",
    {
      schema: {
        params: idParams,
        body: updateProjectSchema,
        response: { 200: latexProjectSchema, 400: errorBody, 404: errorBody },
      },
    },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const body = request.body;

      let entrypoint: string | undefined;
      if (body.entrypoint !== undefined) {
        const confined = await confinedOr400(reply, project.id, body.entrypoint, "entrypoint");
        if (!confined) return reply;
        entrypoint = confined.relativePath;
      }

      const now = new Date().toISOString();
      const ok = await updateLatexProject(pid(request), project.id, { title: body.title?.trim(), entrypoint }, now);
      if (!ok) return reply.status(404).send({ error: "NOT_FOUND" });
      return reply.send(
        toLatexProject(present(await getLatexProject(pid(request), project.id), "the project just updated")),
      );
    },
  );

  app.delete(
    "/latex/:id",
    { schema: { params: idParams, response: { 204: z.null(), 404: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;

      await cancelAndSettleLatexCompile(project.id);

      if (!(await deleteLatexProject(pid(request), project.id))) {
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      await removeProjectTree(projectDirFor(project.id), request.log);
      return reply.status(204).send(null);
    },
  );

  app.get(
    "/latex/:id/files",
    { schema: { params: idParams, response: { 200: latexFileListSchema, 404: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      return reply.send(await listProjectFiles(project.id));
    },
  );

  app.get("/latex/:id/files/*", { schema: { params: fileParams } }, async (request, reply) => {
    const project = await requireProject(request, reply);
    if (!project) return reply;
    const raw = wildcard(request);
    const confined = await confinedOr400(reply, project.id, raw, "path", false);
    if (!confined) return reply;
    if (isBuildArtifactPath(confined.relativePath)) {
      return reply.status(404).send({ error: "NOT_FOUND" });
    }

    const stored = await openStoredFile(confined.absolutePath);
    if (!stored) return reply.status(404).send({ error: "NOT_FOUND" });

    reply.header("X-File-Version", fileVersion(stored.info));
    return sendFile(request, reply, stored.handle, stored.info, contentTypeFor(confined.relativePath));
  });

  app.put(
    "/latex/:id/files/*",
    {
      bodyLimit: MAX_PROJECT_BYTES,
      schema: {
        params: fileParams,
        response: {
          200: latexFileSchema,
          201: latexFileSchema,
          400: errorBody,
          404: errorBody,
          409: errorBody,
          412: fileChangedSchema,
          413: errorBody,
        },
      },
    },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const confined = await confinedOr400(reply, project.id, wildcard(request), "path");
      if (!confined) return reply;
      if (refuseUnaccountablePath(reply, confined.relativePath, "path")) return reply;

      const content = bodyToContent(request.body);
      if (content === null) {
        return reply.status(400).send({
          error: "INVALID_REQUEST",
          message: 'Send the file contents as a text/plain body, or as JSON `{ "content": "..." }`.',
        });
      }

      const incoming = Buffer.byteLength(content, "utf8");
      const files = await accountedFilesOr409(reply, project.id);
      if (!files) return reply;
      const existing = files.find((f) => f.path === confined.relativePath);
      const projected = totalBytes(files) - (existing?.sizeBytes ?? 0) + incoming;
      if (projected > MAX_PROJECT_BYTES) {
        return reply.status(413).send({
          error: "PROJECT_TOO_LARGE",
          limitBytes: MAX_PROJECT_BYTES,
          message: "This project has reached its size limit. Delete something first.",
        });
      }

      const madeFrom = request.headers["if-match"];
      const isNew = request.headers["if-none-match"] === "*";
      const expected: ExpectedFile = isNew ? "none" : madeFrom === undefined ? "any" : { version: madeFrom };
      const saved = await saveProjectFile(project.id, confined, content, expected);
      if (!saved.ok) {
        const message = isNew
          ? "A file already exists at that path."
          : `This file was ${saved.current ? "changed" : "deleted or renamed"} somewhere else.`;
        return reply.status(412).send({ error: "FILE_CHANGED", message, file: saved.current });
      }
      await touchLatexProject(project.id, new Date().toISOString());

      return reply
        .status(saved.created ? 201 : 200)
        .header("X-File-Version", saved.version)
        .send(saved.file);
    },
  );

  app.post("/latex/:id/files/*", { schema: { params: fileParams } }, async (request, reply) => {
    const project = await requireProject(request, reply);
    if (!project) return reply;
    const confined = await confinedOr400(reply, project.id, wildcard(request), "path");
    if (!confined) return reply;
    if (refuseUnaccountablePath(reply, confined.relativePath, "path")) return reply;

    if (!request.isMultipart()) {
      return reply.status(400).send({ error: "INVALID_REQUEST", message: "Send the file as a multipart upload." });
    }
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: "INVALID_REQUEST", message: "No file field found in upload." });
    }

    const files = await accountedFilesOr409(reply, project.id);
    if (!files) return reply;
    const existing = files.find((f) => f.path === confined.relativePath);
    const budget = MAX_PROJECT_BYTES - (totalBytes(files) - (existing?.sizeBytes ?? 0));

    await mkdir(dirname(confined.absolutePath), { recursive: true });
    const temp = `${confined.absolutePath}.upload-${randomUUID()}`;
    try {
      await pipeline(data.file, createWriteStream(temp));
      const { size } = await stat(temp);
      if (data.file.truncated) {
        await rm(temp, { force: true });
        return reply.status(413).send({ error: "FILE_TOO_LARGE", message: "File exceeds the upload size limit." });
      }
      if (size > budget) {
        await rm(temp, { force: true });
        return reply.status(413).send({
          error: "PROJECT_TOO_LARGE",
          limitBytes: MAX_PROJECT_BYTES,
          message: "This file would push the project past its size limit.",
        });
      }
      await inTurn(confined.absolutePath, () => rename(temp, confined.absolutePath));
    } catch (err) {
      await rm(temp, { force: true }).catch(() => {});
      throw err;
    }

    const now = new Date().toISOString();
    await touchLatexProject(project.id, now);
    const info = await stat(confined.absolutePath);
    return reply.status(existing ? 200 : 201).send(
      latexFileSchema.parse({
        path: confined.relativePath,
        sizeBytes: info.size,
        updatedAt: new Date(info.mtimeMs).toISOString(),
      }),
    );
  });

  app.delete(
    "/latex/:id/files/*",
    { schema: { params: fileParams, response: { 204: z.null(), 400: errorBody, 404: errorBody, 409: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const confined = await confinedOr400(reply, project.id, wildcard(request), "path", false);
      if (!confined) return reply;
      if (isBuildArtifactPath(confined.relativePath)) {
        return reply.status(404).send({ error: "NOT_FOUND" });
      }

      let info;
      try {
        info = await lstat(confined.absolutePath);
      } catch {
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      if (info.isDirectory()) {
        return reply.status(400).send({
          error: "NOT_A_FILE",
          message: "That path is a directory. Delete the files inside it instead.",
        });
      }

      if (confined.relativePath === project.entrypoint) {
        return reply.status(409).send({
          error: "IS_ENTRYPOINT",
          message: `${confined.relativePath} is this project's main file. Make another file the main one first, then delete it.`,
        });
      }

      await rm(confined.absolutePath, { force: true });
      await pruneEmptyDirs(project.id, confined.absolutePath);
      await touchLatexProject(project.id, new Date().toISOString());
      return reply.status(204).send(null);
    },
  );

  app.post(
    "/latex/:id/rename",
    {
      schema: {
        params: idParams,
        body: renameSchema,
        response: { 200: latexFileSchema, 400: errorBody, 404: errorBody, 409: errorBody },
      },
    },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const body = request.body;

      const from = await confinedOr400(reply, project.id, body.from, "from");
      if (!from) return reply;
      const to = await confinedOr400(reply, project.id, body.to, "to");
      if (!to) return reply;
      if (refuseUnaccountablePath(reply, to.relativePath, "to")) return reply;

      if (from.relativePath === to.relativePath) {
        return reply.status(400).send({ error: "INVALID_REQUEST", message: "`from` and `to` are the same path." });
      }

      let info;
      try {
        info = await lstat(from.absolutePath);
      } catch {
        return reply.status(404).send({ error: "NOT_FOUND", message: "No such file in this project." });
      }
      if (!info.isFile()) {
        return reply.status(400).send({ error: "NOT_A_FILE", message: "Only files can be renamed." });
      }
      try {
        await lstat(to.absolutePath);
        return reply.status(409).send({ error: "ALREADY_EXISTS", message: "A file already exists at that path." });
      } catch {
        // Good — the destination is free.
      }

      await mkdir(dirname(to.absolutePath), { recursive: true });
      await rename(from.absolutePath, to.absolutePath);
      await pruneEmptyDirs(project.id, from.absolutePath);

      const now = new Date().toISOString();
      if (project.entrypoint === from.relativePath) {
        await updateLatexProject(pid(request), project.id, { entrypoint: to.relativePath }, now);
      } else {
        await touchLatexProject(project.id, now);
      }

      const info2 = await stat(to.absolutePath);
      return reply.send(
        latexFileSchema.parse({
          path: to.relativePath,
          sizeBytes: info2.size,
          updatedAt: new Date(info2.mtimeMs).toISOString(),
        }),
      );
    },
  );

  app.post(
    "/latex/:id/compile",
    { schema: { params: idParams, response: { 200: latexCompileResultSchema, 404: errorBody, 409: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;

      const started = await startLatexCompile(project, uid(request));
      if (started.kind === "busy") {
        return reply.status(409).send({
          error: "COMPILE_BUSY",
          message: started.message,
          runningProjectId: started.runningProject.id,
        });
      }
      return reply.send(await started.done);
    },
  );

  app.post(
    "/latex/:id/cancel",
    { schema: { params: idParams, response: { 200: cancelSchema, 404: errorBody, 409: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;

      const subject = uid(request);
      const runningRow = await getRunningLatexCompile(subject);
      const running = runningRow ?? runningLatexCompileInProcess(subject);
      if (running && running.id !== project.id) {
        if (!runningRow) {
          return reply.status(409).send({
            error: "COMPILE_ELSEWHERE",
            message:
              "This project isn't compiling — a compile on a deleted project is still finishing on your account. It stops on its own; try again in a moment.",
          });
        }
        const sameProfile = running.profile_id === pid(request);
        return reply.status(409).send({
          error: "COMPILE_ELSEWHERE",
          message: sameProfile
            ? `This project isn't compiling — “${running.title}” is. Cancel the compile from that project.`
            : `This project isn't compiling — another profile on your account is compiling “${running.title}”.`,
          runningProjectId: running.id,
        });
      }

      const cancelled = await cancelAndSettleLatexCompile(project.id);
      return reply.send({ cancelled });
    },
  );

  app.get(
    "/latex/:id/pdf",
    { schema: { params: idParams, querystring: z.object({ download: z.string().optional().catch(undefined) }) } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const path = draftPdfPathFor(project.id);
      let info;
      try {
        info = await stat(path);
      } catch {
        return reply.status(404).send({ error: "NOT_COMPILED", message: "This project has no compiled PDF yet." });
      }
      reply.header(
        "Content-Disposition",
        request.query.download === "1"
          ? attachmentDisposition(project.title, "pdf", "draft")
          : 'inline; filename="out.pdf"',
      );
      return sendFile(request, reply, path, info, "application/pdf");
    },
  );

  app.get("/latex/:id/source.zip", { schema: { params: idParams } }, async (request, reply) => {
    const project = await requireProject(request, reply);
    if (!project) return reply;
    const archive = await zipProjectTree(project.id);
    if (!archive.ok) {
      return reply.status(409).send({ error: "PROJECT_TREE_TRUNCATED", message: archive.message });
    }
    return reply
      .header("Content-Type", "application/zip")
      .header("Content-Disposition", attachmentDisposition(project.title, "zip", "draft"))
      .header("Cache-Control", "private, no-store")
      .send(archive.bytes);
  });

  app.get(
    "/latex/:id/log",
    { schema: { params: idParams, response: { 200: latexCompileResultSchema, 404: errorBody } } },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;
      const result = await readLatexCompileResult(project.id);
      if (!result) {
        return reply.status(404).send({ error: "NOT_COMPILED", message: "This project has never been compiled." });
      }
      return reply.send(result);
    },
  );

  app.post(
    "/latex/:id/publish",
    {
      schema: {
        params: idParams,
        response: {
          200: publishedSchema,
          201: publishedSchema,
          404: errorBody,
          409: errorBody,
          422: compileFailedSchema,
          500: errorBody,
        },
      },
    },
    async (request, reply) => {
      const project = await requireProject(request, reply);
      if (!project) return reply;

      const started = await startLatexCompile(project, uid(request));
      if (started.kind === "busy") {
        return reply.status(409).send({
          error: "COMPILE_BUSY",
          message: started.message,
          runningProjectId: started.runningProject.id,
        });
      }
      const result = await started.done;
      if (result.status !== "ready") {
        return reply.status(422).send({
          error: "COMPILE_FAILED",
          message:
            "This document does not compile, so there is nothing to save to the gallery. Fix the errors in the log and try again.",
          result,
        });
      }

      let pdfBytes: Buffer;
      try {
        pdfBytes = await readFile(draftPdfPathFor(project.id));
      } catch (err) {
        request.log.error({ err, projectId: project.id }, "publish: compile reported ready with no PDF");
        return reply.status(500).send({
          error: "NO_PDF",
          message: "The compile succeeded but its PDF could not be read. Try compiling again.",
        });
      }

      const now = new Date().toISOString();

      const archive = await zipProjectTree(project.id);
      if (!archive.ok) {
        return reply.status(409).send({ error: "PROJECT_TREE_TRUNCATED", message: archive.message });
      }

      const fresh = await getLatexProject(pid(request), project.id);
      if (!fresh) {
        return reply.status(404).send({ error: "NOT_FOUND" });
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
          return reply.status(409).send({
            error: "PUBLISH_RACED",
            message:
              "Another save of this project to the gallery finished first. Save again to add your version to it.",
          });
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

      return reply.status(createdBook ? 201 : 200).send({
        book: toLibraryBook(
          present(await getBook(bookId), "the book just published"),
          (await getProfileProgress(pid(request), bookId)) ?? { progress: 0, locator: null },
        ),
        version: toDocumentVersion(version, pdfBytes.byteLength),
      });
    },
  );

  app.get(
    "/library/:id/versions",
    { schema: { params: idParams, response: { 200: versionListSchema, 404: errorBody } } },
    async (request, reply) => {
      const { id } = request.params;
      const book = await getBook(id);
      if (!book) return reply.status(404).send({ error: "Book not found." });

      const versions = await Promise.all((await listDocumentVersions(id)).map(versionToWire));
      return reply.send({
        versions,
        currentVersionId: (await getProfileProgress(pid(request), id))?.version_id ?? null,
      });
    },
  );

  app.delete(
    "/library/:id/versions/:versionId",
    {
      schema: {
        params: z.object({ id: z.string(), versionId: z.string() }),
        response: { 204: z.null(), 404: errorBody },
      },
    },
    async (request, reply) => {
      const { id, versionId } = request.params;
      const book = await getBook(id);
      if (!book) return reply.status(404).send({ error: "Book not found." });
      const version = await getDocumentVersion(versionId);
      if (!version || version.book_id !== id) {
        return reply.status(404).send({ error: "Version not found." });
      }

      const wasLatest = (await getLatestDocumentVersion(id))?.id === version.id;
      // Once the version is gone a place no longer says which one it was in, and its page would count in another.
      await resetProgressOnVersion(id, version.id);
      await deleteDocumentVersion(version.id);
      await rm(versionPdfPathFor(version.id), { force: true });
      await rm(versionZipPathFor(version.id), { force: true });

      if ((await countDocumentVersions(id)) === 0) {
        await deleteBookWithArtifacts(book, request.log);
        return reply.status(204).send(null);
      }

      if (wasLatest) {
        const latest = present(await getLatestDocumentVersion(id), "the latest document version");
        try {
          await writeLibraryArtifacts(id, await readFile(versionPdfPathFor(latest.id)), book.title, request);
        } catch (err) {
          request.log.warn({ err, bookId: id }, "version delete: library file could not follow the new newest version");
        }
      }
      return reply.status(204).send(null);
    },
  );
};
