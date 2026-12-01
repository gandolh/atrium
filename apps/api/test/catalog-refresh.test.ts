import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { FastifyBaseLogger } from "fastify";
import { CATALOG_DB_PATH } from "../src/config.js";
import {
  liveCatalog,
  refreshCatalog,
  refreshDownloadCounts,
  refreshWhenDue,
  startCatalogRefresh,
  stopCatalogRefresh,
} from "../src/features/catalog/refresh.service.js";
import { SourcesFailedError } from "../src/features/catalog/sources.service.js";

// The refresh of the catalog copy against fixture feeds served by a fake
// fetch: the PGLAF mirror first, gutenberg.org second, and nothing reaches the
// network. Each test starts from no copy at all.

const CSV = readFileSync(new URL("fixtures/catalog/pg_catalog.csv", import.meta.url));
const TAR = readFileSync(new URL("fixtures/catalog/rdf-files.tar.bz2", import.meta.url));
const MIRROR = "https://gutenberg.pglaf.org/cache/epub/feeds/";
const ORIGIN = "https://www.gutenberg.org/cache/epub/feeds/";
const IMPORTING = `${CATALOG_DB_PATH}.importing`;
const DAY = 24 * 60 * 60 * 1000;

type Route = () => Response | Promise<Response>;

/** A fetch that answers from `routes` and records every URL; anything else is a 404, never the network. */
function fakeFetch(routes: Record<string, Route>) {
  const calls: string[] = [];
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    return routes[url]?.() ?? new Response("not found", { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const feeds = (csv: Buffer = CSV): Record<string, Route> => ({
  [`${MIRROR}pg_catalog.csv.gz`]: () => new Response(gzipSync(csv)),
  [`${MIRROR}rdf-files.tar.bz2`]: () => new Response(TAR),
});

/** A logger that keeps what it is told. */
function recordingLog() {
  const lines: { level: string; msg: string; reason?: string }[] = [];
  const at =
    (level: string) =>
    (obj: unknown, msg?: string): void => {
      const fields = typeof obj === "object" && obj !== null ? (obj as { reason?: string }) : {};
      lines.push({ level, msg: msg ?? String(obj), reason: fields.reason });
    };
  const log = { info: at("info"), warn: at("warn"), error: at("error") } as unknown as FastifyBaseLogger;
  return { log, lines };
}

function search(q: string) {
  const store = liveCatalog();
  assert.ok(store, "there is a copy");
  return store.search({ words: [q], topic: [], languages: [], order: "oldest", limit: 50, offset: 0 }).rows;
}

afterEach(async () => {
  mock.timers.reset();
  await stopCatalogRefresh();
  rmSync(CATALOG_DB_PATH, { force: true });
});

describe("refreshing the catalog copy", () => {
  it("imports the feed into catalog.db, then swaps a new copy in whole", async () => {
    const first = fakeFetch(feeds());
    assert.equal(await refreshCatalog({ fetch: first.fetch }), 13);
    assert.deepEqual(first.calls, [`${MIRROR}pg_catalog.csv.gz`]);
    assert.ok(existsSync(CATALOG_DB_PATH));
    assert.ok(!existsSync(IMPORTING));
    const before = liveCatalog();
    assert.deepEqual(
      search("dickens").map((book) => book.id),
      [46, 98, 1400],
    );

    // A week later Gutenberg has added a book and the feed carries it.
    const added = '99999,Text,2026-11-29,Bleak House Revisited,en,"Dickens, Charles, 1812-1870",,PR,\r\n';
    const second = fakeFetch(feeds(Buffer.concat([CSV, Buffer.from(added)])));
    assert.equal(await refreshCatalog({ fetch: second.fetch }), 14);
    assert.notEqual(liveCatalog(), before);
    assert.deepEqual(
      search("dickens").map((book) => book.id),
      [46, 98, 1400, 99999],
    );
    assert.ok(!existsSync(IMPORTING));
  });

  it("sets the download counts in one go, and carries them into the next copy", async () => {
    const { fetch, calls } = fakeFetch(feeds());
    await assert.rejects(refreshDownloadCounts({ fetch }), /no catalog copy/);
    await refreshCatalog({ fetch });
    assert.equal(await refreshDownloadCounts({ fetch }), 8);
    assert.ok(calls.includes(`${MIRROR}rdf-files.tar.bz2`));
    const countedAt = liveCatalog()?.countsImportedAt();
    assert.ok(countedAt);
    assert.equal(search("frankenstein")[0]?.downloads, 98012);

    await refreshCatalog({ fetch });
    assert.equal(liveCatalog()?.countsImportedAt(), countedAt);
    assert.equal(search("frankenstein")[0]?.downloads, 98012);
  });

  it("falls back to gutenberg.org when the mirror refuses or breaks off", async () => {
    const gz = gzipSync(CSV);
    const { fetch, calls } = fakeFetch({
      // The mirror sends half the file and stops.
      [`${MIRROR}pg_catalog.csv.gz`]: () => new Response(gz.subarray(0, gz.length >> 1)),
      [`${ORIGIN}pg_catalog.csv.gz`]: () => new Response(gz),
    });
    assert.equal(await refreshCatalog({ fetch }), 13);
    assert.deepEqual(calls, [`${MIRROR}pg_catalog.csv.gz`, `${ORIGIN}pg_catalog.csv.gz`]);
    assert.ok(!existsSync(IMPORTING));
  });

  it("keeps the old copy, and deletes the partial file, when no source serves the feed", async () => {
    await refreshCatalog(fakeFetch(feeds()));
    const kept = liveCatalog();
    const importedAt = kept?.importedAt();

    const gz = gzipSync(CSV);
    const broken = fakeFetch({
      [`${MIRROR}pg_catalog.csv.gz`]: () => new Response(gz.subarray(0, gz.length - 20)),
      [`${ORIGIN}pg_catalog.csv.gz`]: () => new Response("Temporarily Down for Maintenance", { status: 503 }),
    });
    const failure = await refreshCatalog(broken).then(
      () => assert.fail("the refresh should fail"),
      (err: unknown) => err,
    );
    assert.ok(failure instanceof SourcesFailedError);
    assert.match(failure.message, /gutenberg\.pglaf\.org: .*; www\.gutenberg\.org: HTTP 503$/);
    assert.equal(liveCatalog(), kept);
    assert.equal(liveCatalog()?.importedAt(), importedAt);
    assert.deepEqual(
      search("dickens").map((book) => book.id),
      [46, 98, 1400],
    );
    assert.ok(!existsSync(IMPORTING));
  });

  it("logs one line for a failed refresh, and keeps the counts too", async () => {
    const { log, lines } = recordingLog();
    const good = fakeFetch(feeds());
    await refreshWhenDue(log, good);
    assert.deepEqual(
      lines.map((line) => line.msg),
      ["imported the Project Gutenberg catalog", "imported Project Gutenberg download counts"],
    );

    lines.length = 0;
    mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * DAY });
    const down = fakeFetch({});
    await refreshWhenDue(log, down);
    assert.equal(lines.length, 2);
    assert.equal(lines[0]?.level, "warn");
    assert.match(lines[0]?.msg ?? "", /^Gutenberg catalog refresh failed; kept the copy imported /);
    assert.match(lines[0]?.reason ?? "", /gutenberg\.pglaf\.org: HTTP 404; www\.gutenberg\.org: HTTP 404$/);
    assert.match(lines[1]?.msg ?? "", /^Gutenberg download counts refresh failed; kept the counts imported /);
    assert.equal(search("frankenstein")[0]?.downloads, 98012);
  });

  it("refreshes only what is due: the copy after a week, the counts after 30 days", async () => {
    const start = Date.parse("2026-12-01T00:00:00.000Z");
    mock.timers.enable({ apis: ["Date"], now: start });
    const { log } = recordingLog();
    const { fetch, calls } = fakeFetch(feeds());
    const fetched = () => calls.map((url) => url.slice(url.lastIndexOf("/") + 1));

    await refreshWhenDue(log, { fetch });
    assert.deepEqual(fetched(), ["pg_catalog.csv.gz", "rdf-files.tar.bz2"]);

    calls.length = 0;
    mock.timers.setTime(start + 6 * DAY);
    await refreshWhenDue(log, { fetch });
    assert.deepEqual(fetched(), []);

    mock.timers.setTime(start + 8 * DAY);
    await refreshWhenDue(log, { fetch });
    assert.deepEqual(fetched(), ["pg_catalog.csv.gz"]);

    calls.length = 0;
    mock.timers.setTime(start + 31 * DAY);
    await refreshWhenDue(log, { fetch });
    assert.deepEqual(fetched(), ["pg_catalog.csv.gz", "rdf-files.tar.bz2"]);
  });
});

describe("the refresh timer", () => {
  /** Let the refresh's own I/O run until `done` holds (setTimeout is not mocked, setInterval is). */
  async function settle(done: () => boolean): Promise<void> {
    for (let turn = 0; turn < 1000 && !done(); turn++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.ok(done(), "the refresh settled");
  }

  it("imports at start when there is no copy, then checks every hour and refreshes after a week", async () => {
    const start = Date.parse("2026-12-01T00:00:00.000Z");
    mock.timers.enable({ apis: ["Date", "setInterval"], now: start });
    const { log, lines } = recordingLog();
    const { fetch, calls } = fakeFetch(feeds());

    startCatalogRefresh(log, { fetch });
    await settle(() => lines.length === 2);
    assert.equal(liveCatalog()?.importedAt(), new Date(start).toISOString());
    assert.equal(calls.length, 2);

    // An hour on: checked, nothing due.
    mock.timers.tick(60 * 60 * 1000);
    await settle(() => true);
    assert.equal(calls.length, 2);

    // A week and an hour on: the copy is due again, the counts are not.
    mock.timers.setTime(start + 7 * DAY);
    mock.timers.tick(60 * 60 * 1000);
    await settle(() => lines.length === 3);
    assert.equal(calls.length, 3);
    assert.equal(liveCatalog()?.importedAt(), new Date(start + 7 * DAY + 60 * 60 * 1000).toISOString());
  });

  it("opens the copy on disk at start instead of importing again", async () => {
    await refreshCatalog(fakeFetch(feeds()));
    await refreshDownloadCounts(fakeFetch(feeds()));
    await stopCatalogRefresh();
    assert.equal(liveCatalog(), null);

    const { log, lines } = recordingLog();
    const { fetch, calls } = fakeFetch(feeds());
    startCatalogRefresh(log, { fetch });
    assert.deepEqual(
      search("dickens").map((book) => book.id),
      [46, 98, 1400],
    );
    await stopCatalogRefresh();
    assert.deepEqual(calls, []);
    assert.deepEqual(lines, []);
  });

  it("replaces a copy it cannot open", async () => {
    await stopCatalogRefresh();
    writeFileSync(CATALOG_DB_PATH, "not a database");
    const { log, lines } = recordingLog();
    const { fetch } = fakeFetch(feeds());
    startCatalogRefresh(log, { fetch });
    assert.match(lines[0]?.msg ?? "", /could not be opened; importing a new one/);
    for (let turn = 0; turn < 1000 && lines.length < 3; turn++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(lines[1]?.msg, "imported the Project Gutenberg catalog");
    assert.equal(search("frankenstein")[0]?.id, 84);
  });
});
