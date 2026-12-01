import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";

const healthSchema = z.object({ status: z.literal("ok") });

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/health", { schema: { response: { 200: healthSchema } } }, async () => ({ status: "ok" as const }));
};
