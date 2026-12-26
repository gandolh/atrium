import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { documentVersionSchema, latexCompileResultSchema, libraryBookSchema } from "@ebook-reader/shared";
import { listDocumentVersions } from "../../db/latex-store.js";
import { getBook } from "../../db/library-store.js";
import { getProfileProgress } from "../../db/profiles-store.js";
import { errorBody } from "../../plugins/errors.js";
import { deleteVersion, publishProject } from "./publish.service.js";
import { pid, requireProject, uid, versionToWire } from "./service.js";

const idParams = z.object({ id: z.string() });
const publishedSchema = z.object({ book: libraryBookSchema, version: documentVersionSchema });
const compileFailedSchema = z.object({ error: z.string(), message: z.string(), result: latexCompileResultSchema });
const versionListSchema = z.object({
  versions: z.array(documentVersionSchema),
  currentVersionId: z.string().nullable(),
});

/** Saving a project to the gallery, and the versions of the book it became. */
export const publishRoutes: FastifyPluginAsyncZod = async (app) => {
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

      const outcome = await publishProject(project, {
        accountId: uid(request),
        profileId: pid(request),
        log: request.log,
      });
      switch (outcome.kind) {
        case "published":
          return reply.status(outcome.created ? 201 : 200).send({ book: outcome.book, version: outcome.version });
        case "busy":
          return reply.status(409).send({
            error: "COMPILE_BUSY",
            message: outcome.message,
            runningProjectId: outcome.runningProjectId,
          });
        case "compile-failed":
          return reply.status(422).send({ error: "COMPILE_FAILED", message: outcome.message, result: outcome.result });
        case "no-pdf":
          return reply.status(500).send({ error: "NO_PDF", message: outcome.message });
        case "tree-truncated":
          return reply.status(409).send({ error: "PROJECT_TREE_TRUNCATED", message: outcome.message });
        case "not-found":
          return reply.status(404).send({ error: "NOT_FOUND" });
        case "raced":
          return reply.status(409).send({ error: "PUBLISH_RACED", message: outcome.message });
      }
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
      const outcome = await deleteVersion(request.params.id, request.params.versionId, request.log);
      if (outcome.kind === "no-book") return reply.status(404).send({ error: "Book not found." });
      if (outcome.kind === "no-version") return reply.status(404).send({ error: "Version not found." });
      return reply.status(204).send(null);
    },
  );
};
