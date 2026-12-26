import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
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

const CSV = readFileSync(new URL("fixtures/catalog/pg_catalog.csv", import.meta.url));
const TAR = readFileSync(new URL("fixtures/catalog/rdf-files.tar.bz2", import.meta.url));
const MIRROR = "https://gutenberg.pglaf.org/cache/epub/feeds/";
const ORIGIN = "https://www.gutenberg.org/cache/epub/feeds/";
const IMPORTING = `${CATALOG_DB_PATH}.importing`;
const DAY = 24 * 60 * 60 * 1000;

type Route = () => Response | Promise<Response>;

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

    mock.timers.tick(60 * 60 * 1000);
    await settle(() => true);
    assert.equal(calls.length, 2);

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

describe("CATALOG_REFRESH", () => {
  const run = promisify(execFile);
  const script = fileURLToPath(new URL("fixtures/start-catalog-refresh.ts", import.meta.url));
  const OFF = "CATALOG_REFRESH is off: the Gutenberg catalog is neither fetched nor refreshed";
  const onDisk = () => readdirSync(dirname(CATALOG_DB_PATH)).filter((name) => name.startsWith("catalog"));

  async function start(setting: string): Promise<{ calls: number; lines: string[]; books: number | null }> {
    const env: NodeJS.ProcessEnv = { ...process.env, CATALOG_REFRESH: setting };
    delete env.NODE_TEST_CONTEXT;
    const { stdout } = await run(process.execPath, ["--import", "tsx", script], { env });
    return JSON.parse(stdout);
  }

  it("off asks for nothing in a month and makes no copy", async () => {
    assert.deepEqual(await start("off"), { calls: 0, lines: [OFF], books: null });
    assert.deepEqual(onDisk(), []);
  });

  it("off opens the copy that is there, however old, and never writes to it", async () => {
    await refreshCatalog(fakeFetch(feeds()));
    await stopCatalogRefresh();
    const copy = readFileSync(CATALOG_DB_PATH);

    assert.deepEqual(await start("off"), { calls: 0, lines: [OFF], books: 13 });
    assert.deepEqual(readFileSync(CATALOG_DB_PATH), copy);
    assert.deepEqual(onDisk(), ["catalog.db"]);
  });

  it("off leaves a copy it can't open as it is, and doesn't say that a new one comes", async () => {
    writeFileSync(CATALOG_DB_PATH, "not a database");
    const { calls, lines, books } = await start("off");
    assert.deepEqual({ calls, books }, { calls: 0, books: null });
    assert.deepEqual(lines, ["the Gutenberg catalog copy could not be opened", OFF]);
    assert.equal(readFileSync(CATALOG_DB_PATH, "utf8"), "not a database");
  });

  for (const setting of ["on", ""]) {
    it(`${JSON.stringify(setting)} asks both sources, as without the setting`, async () => {
      const { calls, lines } = await start(setting);
      assert.equal(calls, 2);
      assert.deepEqual(lines, ["Gutenberg catalog import failed; Discover has no catalog until the next try"]);
    });
  }

  for (const setting of ["of", "OFF", "false", "0"]) {
    it(`${JSON.stringify(setting)} stops the start and names the setting`, async () => {
      await assert.rejects(start(setting), (err: { code: number; stderr: string; stdout: string }) => {
        assert.equal(err.code, 1);
        assert.match(err.stderr, new RegExp(`- CATALOG_REFRESH: expected on or off, got "${setting}"`));
        assert.equal(err.stdout, "");
        return true;
      });
    });
  }
});
