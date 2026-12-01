import fastifyMultipart from "@fastify/multipart";
import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import { MAX_UPLOAD_BYTES } from "../config.js";

const multipartUploads: FastifyPluginAsync = async (app) => {
  await app.register(fastifyMultipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
};

export const multipart = fp(multipartUploads, { name: "multipart" });
