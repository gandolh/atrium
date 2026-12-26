import { mock } from "node:test";
import type { FastifyBaseLogger } from "fastify";
import { liveCatalog, startCatalogRefresh, stopCatalogRefresh } from "../../src/features/catalog/refresh.service.js";

/** Starts the refresh as the server does, lets 31 days pass on a clock of its own, and prints what was asked for. */
const DAY = 24 * 60 * 60 * 1000;
const calls: string[] = [];
const lines: string[] = [];
const line = (fields: unknown, message?: string) => void lines.push(message ?? String(fields));
const log = { info: line, warn: line } as unknown as FastifyBaseLogger;
const fetch = (async (input: string | URL | Request) => {
  calls.push(String(input instanceof Request ? input.url : input));
  return new Response("busy", { status: 503 });
}) as typeof globalThis.fetch;

mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.now() });
startCatalogRefresh(log, { fetch });
mock.timers.tick(31 * DAY);
for (let turn = 0; turn < 50; turn++) await new Promise((resolve) => setImmediate(resolve));

const books = liveCatalog()?.search({ words: [], topic: [], languages: [], order: "oldest", limit: 50, offset: 0 });
await stopCatalogRefresh();
process.stdout.write(JSON.stringify({ calls: calls.length, lines, books: books?.count ?? null }));
