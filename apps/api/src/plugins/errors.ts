import { STATUS_CODES } from "node:http";
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from "@fastify/type-provider-zod";
import type { FastifyError, FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import { z } from "zod";

export const errorBody = z.record(z.string(), z.unknown());

const INVALID_REQUEST = { error: "INVALID_REQUEST" } as const;

export function invalidRequestAs(body: { error: string }) {
  return (error: FastifyError, _request: FastifyRequest, reply: FastifyReply): void => {
    if (hasZodFastifySchemaValidationErrors(error)) void reply.status(400).send(body);
    else void reply.send(error);
  };
}

const errorHandling: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) return reply.status(400).send(INVALID_REQUEST);
    if (isResponseSerializationError(error)) {
      request.log.error(
        { err: { name: error.name, code: error.code }, method: error.method, url: error.url },
        "a reply doesn't match its response schema",
      );
      return reply.status(500).send({ error: "INTERNAL" });
    }
    const status = error.statusCode ?? 500;
    if (status < 500) {
      const { headers } = error as FastifyError & { headers?: Record<string, string> };
      if (headers !== undefined) void reply.headers(headers);
      return reply
        .status(status)
        .send({ statusCode: status, code: error.code, error: STATUS_CODES[status], message: error.message });
    }
    request.log.error({ err: error }, "unhandled error");
    return reply.status(500).send({ error: "INTERNAL" });
  });
};

export const errors = fp(errorHandling, { name: "errors" });
