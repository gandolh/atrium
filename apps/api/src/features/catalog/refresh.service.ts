import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { CATALOG_DB_PATH, CATALOG_REFRESH_ON } from "../../config.js";
import { importCatalogCsv } from "./catalog-csv.js";
import { readDownloadCounts } from "./download-counts.js";
import {
  CATALOG_FEED,
  COUNTS_FEED,
  anySignal,
  bodyOf,
  describeError,
  fetchSource,
  fromSources,
  type SourceOptions,
} from "./sources.service.js";
import { createCatalogFile, openCatalogStore, type CatalogStore } from "./store.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const CATALOG_MAX_AGE_MS = 7 * DAY_MS;
const COUNTS_MAX_AGE_MS = 30 * DAY_MS;
const CHECK_INTERVAL_MS = HOUR_MS;

const CATALOG_TIMEOUT_MS = 15 * 60 * 1000;
const COUNTS_TIMEOUT_MS = 60 * 60 * 1000;

const IMPORTING_PATH = `${CATALOG_DB_PATH}.importing`;

let live: CatalogStore | null = null;
let queue: Promise<unknown> = Promise.resolve();

export function liveCatalog(): CatalogStore | null {
  return live;
}

function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

export function refreshCatalog(options: SourceOptions = {}): Promise<number> {
  return exclusive(async () => {
    const importedAt = new Date().toISOString();
    mkdirSync(dirname(CATALOG_DB_PATH), { recursive: true });
    const books = await fromSources(
      CATALOG_FEED,
      async (url) => {
        rmSync(IMPORTING_PATH, { force: true });
        const writer = createCatalogFile(IMPORTING_PATH);
        try {
          const signal = anySignal(AbortSignal.timeout(CATALOG_TIMEOUT_MS), options.signal);
          await importCatalogCsv(bodyOf(await fetchSource(url, { ...options, signal })), writer);
          if ((live?.countsImportedAt() ?? null) !== null && existsSync(CATALOG_DB_PATH)) {
            writer.copyDownloadCounts(CATALOG_DB_PATH);
          }
          return writer.finish(importedAt);
        } catch (err) {
          writer.close();
          rmSync(IMPORTING_PATH, { force: true });
          throw err;
        }
      },
      { signal: options.signal },
    );
    swapIn();
    return books;
  });
}

function swapIn(): void {
  renameSync(IMPORTING_PATH, CATALOG_DB_PATH);
  const next = openCatalogStore(CATALOG_DB_PATH);
  const previous = live;
  live = next;
  previous?.close();
}

export function refreshDownloadCounts(options: SourceOptions = {}): Promise<number> {
  return exclusive(async () => {
    const store = live;
    if (store === null) throw new Error("there is no catalog copy to set the counts on");
    const counts = await fromSources(
      COUNTS_FEED,
      async (url) => {
        const signal = anySignal(AbortSignal.timeout(COUNTS_TIMEOUT_MS), options.signal);
        return readDownloadCounts(bodyOf(await fetchSource(url, { ...options, signal })));
      },
      { signal: options.signal },
    );
    if (counts.size === 0) throw new Error("the RDF feed held no download counts");
    return store.setDownloadCounts(counts, new Date().toISOString());
  });
}

const ageOf = (iso: string | null, now: number) => (iso === null ? Infinity : now - Date.parse(iso));

const megabytes = (bytes: number) => Math.round(bytes / 100_000) / 10;
const secondsSince = (started: number) => Math.round((performance.now() - started) / 100) / 10;
const peakRss = () => ({ processPeakRssMb: megabytes(process.resourceUsage().maxRSS * 1024) });

export async function refreshWhenDue(log: FastifyBaseLogger, options: SourceOptions = {}): Promise<void> {
  if (ageOf(live?.importedAt() ?? null, Date.now()) >= CATALOG_MAX_AGE_MS) {
    const kept = live?.importedAt() ?? null;
    try {
      const started = performance.now();
      const books = await refreshCatalog(options);
      log.info(
        { books, seconds: secondsSince(started), fileMb: megabytes(statSync(CATALOG_DB_PATH).size), ...peakRss() },
        "imported the Project Gutenberg catalog",
      );
    } catch (err) {
      if (options.signal?.aborted) return;
      log.warn(
        { reason: describeError(err) },
        kept === null
          ? "Gutenberg catalog import failed; Discover has no catalog until the next try"
          : `Gutenberg catalog refresh failed; kept the copy imported ${kept}`,
      );
    }
  }
  if (live !== null && ageOf(live.countsImportedAt(), Date.now()) >= COUNTS_MAX_AGE_MS) {
    const kept = live.countsImportedAt();
    try {
      const started = performance.now();
      const books = await refreshDownloadCounts(options);
      log.info({ books, seconds: secondsSince(started), ...peakRss() }, "imported Project Gutenberg download counts");
    } catch (err) {
      if (options.signal?.aborted) return;
      log.warn(
        { reason: describeError(err) },
        kept === null
          ? "Gutenberg download counts import failed; Popular sorts by newest until the next try"
          : `Gutenberg download counts refresh failed; kept the counts imported ${kept}`,
      );
    }
  }
}

let timer: NodeJS.Timeout | undefined;
let stopping: AbortController | undefined;
let checking: Promise<void> | undefined;

export function startCatalogRefresh(log: FastifyBaseLogger, options: Pick<SourceOptions, "fetch"> = {}): void {
  if (timer !== undefined) return;
  if (live === null && existsSync(CATALOG_DB_PATH)) {
    try {
      live = openCatalogStore(CATALOG_DB_PATH);
    } catch (err) {
      const next = CATALOG_REFRESH_ON ? "; importing a new one" : "";
      log.warn({ reason: describeError(err) }, `the Gutenberg catalog copy could not be opened${next}`);
    }
  }
  if (!CATALOG_REFRESH_ON) {
    log.info("CATALOG_REFRESH is off: the Gutenberg catalog is neither fetched nor refreshed");
    return;
  }
  const controller = new AbortController();
  stopping = controller;
  const check = () => {
    checking ??= refreshWhenDue(log, { ...options, signal: controller.signal }).finally(() => {
      checking = undefined;
    });
  };
  check();
  timer = setInterval(check, CHECK_INTERVAL_MS);
  timer.unref();
}

export async function stopCatalogRefresh(): Promise<void> {
  clearInterval(timer);
  timer = undefined;
  stopping?.abort();
  stopping = undefined;
  await checking;
  await queue;
  live?.close();
  live = null;
}
