import { serializerCompiler, validatorCompiler } from "@fastify/type-provider-zod";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { healthRoutes } from "./features/health/index.js";
import { catalogRoutes } from "./features/catalog/index.js";
import { jukeboxRoutes } from "./features/jukebox/index.js";
import { latexRoutes, publishRoutes } from "./features/latex/index.js";
import { libraryRoutes } from "./features/library/index.js";
import { lookupRoutes } from "./features/lookup/index.js";
import { notesRoutes } from "./features/notes/index.js";
import { profileRoutes } from "./features/profiles/index.js";
import { authGuard } from "./plugins/auth/index.js";
import { errors } from "./plugins/errors.js";
import { multipart } from "./plugins/multipart.js";
import type { Accounts, WardClient } from "../vendor/ward/ward-auth.js";

export async function buildApp(options: {
  accounts: Accounts;
  wardClient?: WardClient;
  server?: FastifyServerOptions;
}): Promise<FastifyInstance> {
  const app = Fastify({ logger: true, ...options.server });

  await app.register(errors);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(authGuard, { accounts: options.accounts, wardClient: options.wardClient });

  await app.register(multipart);

  await app.register(healthRoutes);
  await app.register(libraryRoutes);
  await app.register(catalogRoutes);
  await app.register(notesRoutes);
  await app.register(profileRoutes);
  await app.register(latexRoutes);
  await app.register(publishRoutes);
  await app.register(jukeboxRoutes);
  await app.register(lookupRoutes);

  return app;
}
