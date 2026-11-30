import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { CATALOG_DB_PATH } from "../../config.js";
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

/**
 * Keeping Atrium's copy of the Gutenberg catalog current (D64).
 *
 * - **At start** the copy on disk is opened, so search works at once, and it is
 *   refreshed when it is older than a week (or missing). Download counts are
 *   read when they are older than 30 days (or missing).
 * - **Then** a timer checks the same two ages every hour, which makes the
 *   refreshes weekly and monthly and retries a failed one an hour later.
 * - **A refresh builds a new file and swaps it in.** The import writes
 *   `catalog.db.importing`, renames it over `catalog.db`, and only then opens
 *   it, so a search reads the old copy or the new one and never half of one.
 *   The counts are set in one transaction for the same reason.
 * - **A failed refresh keeps the old copy** and logs one line: the partial file
 *   is deleted and the next check tries again.
 *
 * Refreshes run one at a time. The copy is module state, like the database
 * connection: one per process.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A copy older than this is replaced. */
const CATALOG_MAX_AGE_MS = 7 * DAY_MS;
/** Download counts older than this are read again; Gutenberg's count the last 30 days. */
const COUNTS_MAX_AGE_MS = 30 * DAY_MS;
/** How often the timer checks the two ages. */
const CHECK_INTERVAL_MS = HOUR_MS;

/** A whole import may take this long; past it the attempt fails and the next source is tried. */
const CATALOG_TIMEOUT_MS = 15 * 60 * 1000;
const COUNTS_TIMEOUT_MS = 60 * 60 * 1000;

/** Where a new copy is written before it is renamed into place. Deleted before each import and after a failed one. */
const IMPORTING_PATH = `${CATALOG_DB_PATH}.importing`;

let live: CatalogStore | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** The copy searches read, or null until the first import finishes. */
export function liveCatalog(): CatalogStore | null {
  return live;
}

/** Run `job` after every refresh before it, so two never write at once. */
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Replace the copy with one built from the catalog feed, carrying the
 * current copy's download counts over. Resolves to the number of books;
 * throws, leaving the copy as it was, when no source serves a whole feed.
 */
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

/**
 * Rename the finished file over the copy and open it. The rename is atomic,
 * and the old copy's handle keeps reading its own (now unlinked) file until it
 * is closed here, after the new one is open.
 */
function swapIn(): void {
  renameSync(IMPORTING_PATH, CATALOG_DB_PATH);
  const next = openCatalogStore(CATALOG_DB_PATH);
  const previous = live;
  live = next;
  previous?.close();
}

/**
 * Read every book's download count from the RDF feed and set them on the copy
 * in one transaction. Resolves to the number of books counted; throws, leaving
 * the counts as they were, when there is no copy yet or no source serves a
 * whole feed with counts in it.
 */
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
    // Refreshes run one at a time, so the copy counted for is still the live one.
    return store.setDownloadCounts(counts, new Date().toISOString());
  });
}

const ageOf = (iso: string | null, now: number) => (iso === null ? Infinity : now - Date.parse(iso));

/*
 * What an import cost, in its log line, so the box's log answers how long a real
 * import takes and how much memory it needs. The peak is the process's since it
 * started, which on the first start is the import's.
 */
const megabytes = (bytes: number) => Math.round(bytes / 100_000) / 10;
const secondsSince = (started: number) => Math.round((performance.now() - started) / 100) / 10;
const peakRss = () => ({ processPeakRssMb: megabytes(process.resourceUsage().maxRSS * 1024) });

/**
 * Refresh whatever is due: the copy when it is missing or a week old, then the
 * counts when they are missing or 30 days old. A failure is logged in one line
 * and not thrown; the old copy stays.
 */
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

/**
 * Open the copy on disk and start the refreshes: one check now, then one an
 * hour. A copy that cannot be opened (another schema version, a damaged file)
 * is logged and replaced by the first import. Called once, by `server.ts`.
 */
export function startCatalogRefresh(log: FastifyBaseLogger, options: Pick<SourceOptions, "fetch"> = {}): void {
  if (timer !== undefined) return;
  if (live === null && existsSync(CATALOG_DB_PATH)) {
    try {
      live = openCatalogStore(CATALOG_DB_PATH);
    } catch (err) {
      log.warn({ reason: describeError(err) }, "the Gutenberg catalog copy could not be opened; importing a new one");
    }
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

/**
 * Stop the timer, abort a refresh in flight (it deletes its partial file) and
 * close the copy. Called on shutdown.
 */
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
