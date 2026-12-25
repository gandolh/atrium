import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Socket } from "node:net";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  detectFileType,
  libraryBookSchema,
  libraryListSchema,
  librarySortSchema,
  progressAnswerSchema,
  updateProgressSchema,
  type FileType,
} from "@ebook-reader/shared";
import { attachmentDisposition } from "../../lib/content-disposition.js";
import { coverOwnerId, coverPathFor, filePathFor, versionPdfPathFor } from "../../lib/paths.js";
import { getDocumentVersion } from "../../db/latex-store.js";
import { getProfile, getProfileProgress, upsertProfileProgress } from "../../db/profiles-store.js";
import { toLibraryBook } from "./mapper.js";
import { getBook, touchOpened } from "../../db/library-store.js";
import { startConvert } from "./convert.service.js";
import {
  cancelOrDeleteConversion,
  deleteBookWithArtifacts,
  getBookForProfile,
  listLibraryForProfile,
  setBookCover,
  uploadBook,
} from "./service.js";
import { errorBody, invalidRequestAs } from "../../plugins/errors.js";

const idParams = z.object({ id: z.string() });
const oneString = z.string().optional().catch(undefined);
const convertStartedSchema = z.object({ convertedBookId: z.string(), targetFormat: z.string() });

const CONTENT_TYPE: Record<FileType, string> = {
  pdf: "application/pdf",
  epub: "application/epub+zip",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  webm: "video/webm",
};

type RangeResult = { start: number; end: number } | "unsatisfiable" | null;

function parseRange(header: string | undefined, size: number): RangeResult {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startRaw = "", endRaw = ""] = match;
  if (startRaw === "" && endRaw === "") return null;

  let start: number;
  let end: number;
  if (startRaw === "") {
    const suffix = Number.parseInt(endRaw, 10);
    if (suffix <= 0) return "unsatisfiable";
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number.parseInt(startRaw, 10);
    end = endRaw === "" ? size - 1 : Math.min(Number.parseInt(endRaw, 10), size - 1);
  }

  if (start > end || start >= size) return "unsatisfiable";
  return { start, end };
}

function nowIso(): string {
  return new Date().toISOString();
}

export const libraryRoutes: FastifyPluginAsyncZod = async (app) => {
  const streaming = new Set<Socket>();
  app.addHook("preClose", async () => {
    for (const socket of streaming) socket.destroy();
  });

  app.post("/library", async (request, reply) => {
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: "No file field found in upload." });
    }

    const format = detectFileType(data.filename, data.mimetype);
    if (format === null) {
      return reply.status(400).send({
        error: "Unsupported file type. Accepted formats: PDF, EPUB, MP3, MP4, WebM.",
      });
    }

    const result = await uploadBook(data.file, data.filename, format, request.log);
    if (!result.ok) {
      if (result.reason === "EMPTY") return reply.status(400).send({ error: "This file is empty." });
      return reply.status(413).send({ error: "File exceeds the upload size limit." });
    }
    return reply.status(201).send(result.book);
  });

  app.get(
    "/library",
    {
      schema: {
        querystring: z.object({ sort: librarySortSchema.catch("recent") }),
        response: { 200: libraryListSchema, 401: errorBody },
      },
    },
    async (request, reply) => {
      const profile = request.authProfile;
      if (!profile) return reply.status(401).send({ error: "UNAUTHORIZED" });
      return reply.send(await listLibraryForProfile(profile.id, request.query.sort));
    },
  );

  app.get(
    "/library/:id",
    { schema: { params: idParams, response: { 200: libraryBookSchema, 401: errorBody, 404: errorBody } } },
    async (request, reply) => {
      const profile = request.authProfile;
      if (!profile) return reply.status(401).send({ error: "UNAUTHORIZED" });
      const book = await getBookForProfile(profile.id, request.params.id);
      if (!book) return reply.status(404).send({ error: "Book not found." });
      return reply.send(book);
    },
  );

  app.get(
    "/library/:id/file",
    { schema: { params: idParams, querystring: z.object({ version: oneString, download: oneString }) } },
    async (request, reply) => {
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) return reply.status(404).send({ error: "Book not found." });
      if (request.jukeboxOnly && row.kind !== "audio") {
        return reply.status(403).send({ error: "JUKEBOX_ROLE_FORBIDDEN" });
      }

      if (!request.jukeboxOnly) await touchOpened(id, nowIso());

      const requestedVersion = request.query.version;
      let version;
      if (requestedVersion !== undefined && requestedVersion !== "") {
        version = await getDocumentVersion(requestedVersion);
        if (!version || version.book_id !== id) {
          return reply.status(404).send({ error: "Version not found." });
        }
      }

      const contentType = version ? CONTENT_TYPE.pdf : CONTENT_TYPE[row.format];
      const disposition =
        request.query.download === "1"
          ? attachmentDisposition(
              row.kind === "book" && row.author ? `${row.title} - ${row.author}` : row.title,
              version ? "pdf" : row.format,
              "download",
            )
          : `inline; filename="${version ? `${version.id}.pdf` : `${id}.${row.format}`}"`;

      const filePath = version ? versionPdfPathFor(version.id) : filePathFor(row.id, row.format);
      let size: number;
      let mtimeMs: number;
      try {
        ({ size, mtimeMs } = await stat(filePath));
      } catch {
        return reply.status(404).send({ error: version ? "Version file not found." : "Book file not found." });
      }

      // `no-cache` makes the browser revalidate on every open, but a matching
      // If-None-Match short-circuits to a 304 (no multi-MB re-download of the
      // book) while the touch above still runs. `Accept-Ranges: bytes` is always
      // advertised — media players (and Safari's `bytes=0-1` probe) require it to
      // enable seek/scrub.
      //
      // **The newest file's validator is the file on disk** The id
      // used to double as the ETag on the premise that an id's bytes never
      // change, and a published document breaks it: every publish (and deleting
      // the newest version) copies a version's PDF OVER `library/<id>.pdf`. The
      // browser revalidated with the old id, got a 304, and the reader showed v1
      // labelled as v2. A weak size+mtime validator follows every rewrite path,
      // present and future, with no knowledge of versions.
      //
      // A version's id stays a strong validator: a version artifact is IMMUTABLE
      // by construction (publishing again mints a new id rather than rewriting
      // one), and deriving the ETag from the identity its path comes from is what
      // stops v2 being served out of a cache entry filled by v3.
      const etag = version ? `"${version.id}"` : `W/"${size}-${Math.trunc(mtimeMs)}"`;
      reply.header("Cache-Control", "private, no-cache").header("ETag", etag).header("Accept-Ranges", "bytes");
      if (request.headers["if-none-match"] === etag) {
        return reply.status(304).send();
      }

      const socket = request.raw.socket;
      if (socket instanceof Socket) {
        socket.setTimeout(0);
        streaming.add(socket);
        reply.raw.once("close", () => streaming.delete(socket));
      }

      const range = parseRange(request.headers.range, size);
      if (range === "unsatisfiable") {
        return reply
          .status(416)
          .header("Content-Range", `bytes */${size}`)
          .send({ error: "Requested range not satisfiable." });
      }

      if (range) {
        const { start, end } = range;
        reply
          .status(206)
          .header("Content-Type", contentType)
          .header("Content-Disposition", disposition)
          .header("Content-Range", `bytes ${start}-${end}/${size}`)
          .header("Content-Length", String(end - start + 1));
        return reply.send(createReadStream(filePath, { start, end }));
      }

      reply
        .header("Content-Type", contentType)
        .header("Content-Disposition", disposition)
        .header("Content-Length", String(size));
      return reply.send(createReadStream(filePath));
    },
  );

  app.get(
    "/library/:id/cover",
    { schema: { params: idParams, querystring: z.object({ v: oneString }) } },
    async (request, reply) => {
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) {
        return reply.status(404).send({ error: "No cover for this book." });
      }
      if (request.jukeboxOnly && row.kind !== "audio") {
        return reply.status(403).send({ error: "JUKEBOX_ROLE_FORBIDDEN" });
      }
      const coverPath = coverPathFor(coverOwnerId(row));
      let mtimeMs: number;
      try {
        ({ mtimeMs } = await stat(coverPath));
      } catch {
        return reply.status(404).send({ error: "No cover for this book." });
      }
      const etag = `W/"${Math.trunc(mtimeMs)}"`;
      const versioned = request.query.v !== undefined;
      reply
        .header("Content-Type", "image/jpeg")
        .header("ETag", etag)
        .header("Cache-Control", versioned ? "private, max-age=31536000, immutable" : "private, no-cache");
      if (!versioned && request.headers["if-none-match"] === etag) {
        return reply.status(304).send();
      }
      return reply.send(createReadStream(coverPath));
    },
  );

  app.post("/library/:id/cover", { schema: { params: idParams } }, async (request, reply) => {
    const { id } = request.params;
    const row = await getBook(id);
    if (!row) return reply.status(404).send({ error: "Book not found." });

    if (!request.isMultipart()) {
      return reply.status(400).send({ error: "Send the image as a multipart upload." });
    }
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: "No file field found in upload." });
    }

    let bytes: Buffer;
    try {
      bytes = await data.toBuffer();
    } catch (err) {
      if (data.file.truncated) {
        return reply.status(413).send({ error: "Image exceeds the upload size limit." });
      }
      throw err;
    }

    const result = await setBookCover(row, bytes);
    if (!result.ok) {
      return reply.status(400).send({ error: "That payload is not a decodable image." });
    }
    return reply.status(200).send({ id: row.id, hasCover: true });
  });

  app.patch(
    "/library/:id/progress",
    {
      errorHandler: invalidRequestAs({ error: "progress must be a number in [0, 1]." }),
      schema: {
        params: idParams,
        body: updateProgressSchema,
        response: { 200: progressAnswerSchema, 401: errorBody, 404: errorBody },
      },
    },
    async (request, reply) => {
      const session = request.auth;
      const activeProfile = request.authProfile;
      if (!session || !activeProfile) return reply.status(401).send({ error: "UNAUTHORIZED" });
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) return reply.status(404).send({ error: "Book not found." });
      const body = request.body;

      let targetProfileId = activeProfile.id;
      if (body.profileId !== undefined) {
        const target = await getProfile(body.profileId);
        if (!target || target.subject !== session.user.id) {
          return reply.status(404).send({ error: "NOT_FOUND" });
        }
        targetProfileId = target.id;
      }

      let versionId: string | null = null;
      if (body.versionId) {
        const version = await getDocumentVersion(body.versionId);
        if (!version || version.book_id !== id) {
          return reply.status(404).send({ error: "Version not found." });
        }
        versionId = version.id;
      }

      // A place that was read without a network comes later, and gives way to one that was read since. A device whose
      // clock is ahead can't say that it was read after now.
      const now = nowIso();
      const sent = body.readAt === undefined ? now : new Date(body.readAt).toISOString();
      const readAt = sent < now ? sent : now;
      // One of the two without the other says nothing about the page turn.
      const { device, turn } = body;
      const pageTurn = device !== undefined && turn !== undefined ? { device, turn } : null;
      await upsertProfileProgress(targetProfileId, id, body.progress, body.locator ?? null, readAt, versionId, {
        unlessReadSince: body.readAt !== undefined,
        pageTurn,
      });
      const place = await getProfileProgress(targetProfileId, id);
      // A browser whose stored data is an older copy counts from there, and learns here that its count is behind.
      const isFromThisBrowser = pageTurn !== null && place?.device === pageTurn.device;
      const placeTurn = isFromThisBrowser ? (place.turn ?? undefined) : undefined;
      return reply.send({ ...toLibraryBook(row, place), turn: placeTurn });
    },
  );

  app.post(
    "/library/:id/convert",
    {
      schema: {
        params: idParams,
        response: {
          200: libraryBookSchema,
          202: convertStartedSchema,
          400: errorBody,
          404: errorBody,
          409: errorBody,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) return reply.status(404).send({ error: "Book not found." });

      const result = await startConvert(row);
      switch (result.kind) {
        case "started":
          return reply.status(202).send({ convertedBookId: result.convertedBookId, targetFormat: result.targetFormat });
        case "busy":
          return reply.status(409).send({ error: result.message });
        case "unsupported":
          return reply.status(400).send({ error: result.message });
        case "derived":
          return reply.status(400).send({ error: result.message });
        case "exists":
          return reply.status(200).send(toLibraryBook(result.converted));
      }
    },
  );

  app.delete(
    "/library/:id/convert",
    { schema: { params: idParams, response: { 204: z.null(), 404: errorBody } } },
    async (request, reply) => {
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) return reply.status(404).send({ error: "Book not found." });

      const result = await cancelOrDeleteConversion(id);
      if (!result.ok) {
        return reply.status(404).send({ error: "No conversion to cancel or delete." });
      }
      return reply.status(204).send(null);
    },
  );

  app.delete(
    "/library/:id",
    { schema: { params: idParams, response: { 204: z.null(), 404: errorBody } } },
    async (request, reply) => {
      const { id } = request.params;
      const row = await getBook(id);
      if (!row) return reply.status(404).send({ error: "Book not found." });
      await deleteBookWithArtifacts(row, request.log);
      return reply.status(204).send(null);
    },
  );
};
