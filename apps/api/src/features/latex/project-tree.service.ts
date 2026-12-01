import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";

export async function removeProjectTree(dir: string, log: FastifyBaseLogger): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    } catch {
      // Swallowed here; the existence check below is the real verdict.
    }
    if (!existsSync(dir)) return;
  }
  log.warn({ dir }, "latex project tree could not be fully removed");
}
