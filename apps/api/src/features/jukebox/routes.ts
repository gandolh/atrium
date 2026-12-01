import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  botAdvanceRequestSchema,
  botAdvanceResponseSchema,
  botCommandsQuerySchema,
  botCommandsResponseSchema,
  botStatusRequestSchema,
  botStatusResponseSchema,
  controlRequestSchema,
  discordIdSchema,
  playerListSchema,
  playerSchema,
  queueAddRequestSchema,
  queueMoveRequestSchema,
  settingsRequestSchema,
  trackSchema,
} from "@ebook-reader/shared";
import {
  addToQueue,
  advance,
  changeSettings,
  clearQueue,
  control,
  JukeboxError,
  listPlayers,
  moveInQueue,
  pollCommands,
  readPlayer,
  releaseLongPolls,
  removeFromQueue,
  reportStatus,
  searchTracks,
  type QueueAdder,
} from "./service.js";
import { present } from "../../lib/present.js";
import { errorBody } from "../../plugins/errors.js";

const guildParams = z.object({ guildId: discordIdSchema });
const entryParams = z.object({ guildId: discordIdSchema, entryId: z.string() });
const refusals = { 400: errorBody, 404: errorBody, 409: errorBody } as const;

function entryIdOf(raw: string): number | undefined {
  const entryId = Number(raw);
  return Number.isSafeInteger(entryId) ? entryId : undefined;
}

async function answer(reply: FastifyReply, work: () => Promise<unknown>): Promise<FastifyReply> {
  try {
    return reply.send(await work());
  } catch (error) {
    if (error instanceof JukeboxError) return reply.status(error.status).send({ error: error.code });
    throw error;
  }
}

async function botOnly(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
  if (request.jukeboxOnly) return undefined;
  return reply.status(403).send({ error: "JUKEBOX_BOT_ONLY" });
}

export const jukeboxRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook("preClose", async () => {
    releaseLongPolls();
  });

  app.get(
    "/jukebox/players",
    { schema: { response: { 200: playerListSchema, ...refusals } } },
    async (_request, reply) => answer(reply, listPlayers),
  );

  app.get(
    "/jukebox/players/:guildId",
    { schema: { params: guildParams, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => answer(reply, () => readPlayer(request.params.guildId)),
  );

  app.get(
    "/jukebox/tracks",
    {
      schema: {
        querystring: z.object({ q: z.string().optional().catch(undefined) }),
        response: { 200: z.array(trackSchema), ...refusals },
      },
    },
    async (request, reply) => answer(reply, () => searchTracks(request.query.q)),
  );

  app.post(
    "/jukebox/players/:guildId/control",
    { schema: { params: guildParams, body: controlRequestSchema, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => answer(reply, () => control(request.params.guildId, request.body)),
  );

  app.patch(
    "/jukebox/players/:guildId/settings",
    { schema: { params: guildParams, body: settingsRequestSchema, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => answer(reply, () => changeSettings(request.params.guildId, request.body)),
  );

  app.post(
    "/jukebox/players/:guildId/queue",
    { schema: { params: guildParams, body: queueAddRequestSchema, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => {
      let adder: QueueAdder;
      if (request.jukeboxOnly) {
        if (!request.body.addedBy) return reply.status(400).send({ error: "INVALID_REQUEST" });
        adder = { kind: "discord", name: request.body.addedBy.name };
      } else {
        adder = { kind: "profile", name: present(request.authProfile, "the profile the guard resolved").name };
      }
      return answer(reply, () => addToQueue(request.params.guildId, request.body, adder));
    },
  );

  app.delete(
    "/jukebox/players/:guildId/queue/:entryId",
    { schema: { params: entryParams, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => {
      const entryId = entryIdOf(request.params.entryId);
      if (entryId === undefined) return reply.status(404).send({ error: "ENTRY_NOT_FOUND" });
      return answer(reply, () => removeFromQueue(request.params.guildId, entryId));
    },
  );

  app.post(
    "/jukebox/players/:guildId/queue/:entryId/move",
    {
      schema: {
        params: entryParams,
        body: queueMoveRequestSchema,
        response: { 200: playerSchema, ...refusals },
      },
    },
    async (request, reply) => {
      const entryId = entryIdOf(request.params.entryId);
      if (entryId === undefined) return reply.status(404).send({ error: "ENTRY_NOT_FOUND" });
      return answer(reply, () => moveInQueue(request.params.guildId, entryId, request.body.toIndex));
    },
  );

  app.delete(
    "/jukebox/players/:guildId/queue",
    { schema: { params: guildParams, response: { 200: playerSchema, ...refusals } } },
    async (request, reply) => answer(reply, () => clearQueue(request.params.guildId)),
  );

  app.get(
    "/jukebox/bot/commands",
    {
      onRequest: botOnly,
      schema: {
        querystring: botCommandsQuerySchema,
        response: { 200: botCommandsResponseSchema, 403: errorBody, ...refusals },
      },
    },
    async (request, reply) => {
      const onClose = (listener: () => void) => reply.raw.once("close", listener);
      return answer(reply, () => pollCommands(request.query.after, request.query.wait, onClose));
    },
  );

  app.post(
    "/jukebox/bot/status",
    {
      onRequest: botOnly,
      schema: { body: botStatusRequestSchema, response: { 200: botStatusResponseSchema, 403: errorBody, ...refusals } },
    },
    async (request, reply) => answer(reply, () => reportStatus(request.body)),
  );

  app.post(
    "/jukebox/bot/players/:guildId/advance",
    {
      onRequest: botOnly,
      schema: {
        params: guildParams,
        body: botAdvanceRequestSchema,
        response: { 200: botAdvanceResponseSchema, 403: errorBody, ...refusals },
      },
    },
    async (request, reply) => answer(reply, () => advance(request.params.guildId, request.body)),
  );
};
