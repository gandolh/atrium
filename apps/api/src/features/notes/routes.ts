import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  createNoteFolderSchema,
  createNoteSchema,
  moveNoteSchema,
  noteFolderListSchema,
  noteFolderSchema,
  noteListSchema,
  noteSchema,
  updateNoteFolderSchema,
  updateNoteSchema,
} from "@ebook-reader/shared";
import { NOTE_MAX_BYTES } from "../../config.js";
import { attachmentDisposition } from "../../lib/content-disposition.js";
import { renderNotePdf } from "./note-pdf.service.js";
import { toFolder, toNote, toSummary } from "./mapper.js";
import {
  canonicalNote,
  createFolder,
  createNote,
  listProfileFolders,
  listProfileNotes,
  moveNote,
  readNote,
  removeFolder,
  removeNote,
  saveNote,
  updateFolder,
} from "./service.js";
import { present } from "../../lib/present.js";
import { errorBody } from "../../plugins/errors.js";

const idParams = z.object({ id: z.string() });
const noteChanged = z.object({ error: z.literal("NOTE_CHANGED"), note: noteSchema });

export const notesRoutes: FastifyPluginAsyncZod = async (app) => {
  const pid = (request: FastifyRequest): string => present(request.authProfile, "the profile the guard resolved").id;

  const noteBody = {
    bodyLimit: NOTE_MAX_BYTES,
    errorHandler: (error: Error & { code?: string }, _request: FastifyRequest, reply: FastifyReply) => {
      if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
        return reply.status(413).send({ error: "NOTE_TOO_LARGE" });
      }
      return reply.send(error);
    },
  };

  app.get("/notes", { schema: { response: { 200: noteListSchema } } }, async (request) => {
    const rows = await listProfileNotes(pid(request));
    return rows.map(toSummary);
  });

  app.post(
    "/notes",
    { ...noteBody, schema: { body: createNoteSchema.nullish(), response: { 201: noteSchema, 413: errorBody } } },
    async (request, reply) => {
      const row = await createNote(pid(request), request.body?.title);
      return reply.status(201).send(toNote(row));
    },
  );

  app.get(
    "/notes/:id",
    { schema: { params: idParams, response: { 200: noteSchema, 404: errorBody } } },
    async (request, reply) => {
      const row = await readNote(pid(request), request.params.id);
      if (!row) return reply.status(404).send({ error: "NOT_FOUND" });
      return reply.send(toNote(row));
    },
  );

  app.get("/notes/:id/export.pdf", { schema: { params: idParams } }, async (request, reply) => {
    const row = await readNote(pid(request), request.params.id);
    if (!row) return reply.status(404).send({ error: "NOT_FOUND" });
    const note = canonicalNote(row);
    const bytes = await renderNotePdf(note.title, note.pages);
    return reply
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", attachmentDisposition(note.title, "pdf", "note"))
      .send(Buffer.from(bytes));
  });

  app.patch(
    "/notes/:id",
    {
      ...noteBody,
      schema: {
        params: idParams,
        body: updateNoteSchema,
        response: { 200: noteSchema, 404: errorBody, 412: noteChanged, 413: errorBody },
      },
    },
    async (request, reply) => {
      const madeFrom = request.headers["if-match"]?.replace(/^"(.*)"$/, "$1");
      const { title, pages } = request.body;
      const result = await saveNote(pid(request), request.params.id, { title, pages }, madeFrom);
      if (result.ok) return reply.send(toNote(result.note));
      if (result.reason === "NOT_FOUND") return reply.status(404).send({ error: result.reason });
      return reply.status(412).send({ error: result.reason, note: toNote(result.note) });
    },
  );

  app.delete(
    "/notes/:id",
    { schema: { params: idParams, response: { 204: z.null(), 404: errorBody } } },
    async (request, reply) => {
      if (!(await removeNote(pid(request), request.params.id))) {
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      return reply.status(204).send(null);
    },
  );

  app.patch(
    "/notes/:id/folder",
    { schema: { params: idParams, body: moveNoteSchema, response: { 200: noteSchema, 404: errorBody } } },
    async (request, reply) => {
      const result = await moveNote(pid(request), request.params.id, request.body.folderId);
      if (!result.ok) return reply.status(404).send({ error: "NOT_FOUND" });
      return reply.send(toNote(result.note));
    },
  );

  app.get("/note-folders", { schema: { response: { 200: noteFolderListSchema } } }, async (request) => {
    const rows = await listProfileFolders(pid(request));
    return rows.map(toFolder);
  });

  app.post(
    "/note-folders",
    { schema: { body: createNoteFolderSchema, response: { 201: noteFolderSchema, 404: errorBody } } },
    async (request, reply) => {
      const row = await createFolder(pid(request), request.body);
      if (!row) return reply.status(404).send({ error: "NOT_FOUND" });
      return reply.status(201).send(toFolder(row));
    },
  );

  app.patch(
    "/note-folders/:id",
    {
      schema: {
        params: idParams,
        body: updateNoteFolderSchema,
        response: { 200: noteFolderSchema, 400: errorBody, 404: errorBody },
      },
    },
    async (request, reply) => {
      const result = await updateFolder(pid(request), request.params.id, request.body);
      if (!result.ok) {
        if (result.reason === "CYCLE") return reply.status(400).send({ error: "FOLDER_CYCLE" });
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      return reply.send(toFolder(result.folder));
    },
  );

  app.delete(
    "/note-folders/:id",
    { schema: { params: idParams, response: { 204: z.null(), 404: errorBody } } },
    async (request, reply) => {
      if (!(await removeFolder(pid(request), request.params.id))) {
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      return reply.status(204).send(null);
    },
  );
};
