import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { LIBRARY_FILES_DIR, MAX_UPLOAD_BYTES, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { coverPathFor } from "../src/lib/paths.js";
import { refreshCatalog, refreshDownloadCounts } from "../src/features/catalog/refresh.service.js";
import { buildTestApp, type TestApp } from "./harness.js";
import { CONTAINER, buildZip, opf } from "./zip-builder.js";

const CSV = readFileSync(new URL("fixtures/catalog/pg_catalog.csv", import.meta.url));
const TAR = readFileSync(new URL("fixtures/catalog/rdf-files.tar.bz2", import.meta.url));
const MIRROR = "https://gutenberg.pglaf.org/";
const ORIGIN = "https://www.gutenberg.org/";

let t: TestApp;
let cookie: string;
const realFetch = globalThis.fetch;
let routes: Record<string, () => Response> = {};
const calls: string[] = [];

before(async () => {
  t = await buildTestApp();
  cookie = await t.signIn("reader");
  globalThis.fetch = async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    return routes[url]?.() ?? new Response("not found", { status: 404 });
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  await t.close();
});

const search = (query: string) =>
  t.app.inject({ method: "GET", url: `/catalog/gutenberg${query}`, headers: { cookie } });
const addBook = (gutenbergId: number) =>
  t.app.inject({ method: "POST", url: "/library/import", headers: { cookie }, payload: { gutenbergId } });

describe("searching Discover", () => {
  it("answers 503 until the first import has finished", async () => {
    const res = await search("");
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), {
      error: "Atrium is still importing the Project Gutenberg catalog. Please retry in a minute.",
    });
    assert.deepEqual(calls, []);
  });

  it("searches the copy once it is imported, without a request to Gutenberg", async () => {
    routes = {
      [`${MIRROR}cache/epub/feeds/pg_catalog.csv.gz`]: () => new Response(gzipSync(CSV)),
      [`${MIRROR}cache/epub/feeds/rdf-files.tar.bz2`]: () => new Response(TAR),
    };
    await refreshCatalog();
    calls.length = 0;

    const res = await search("?q=dickens&languages=en");
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.count, 3);
    assert.equal(body.nextPage, null);
    assert.deepEqual(
      body.results.map((book: { title: string }) => book.title),
      ["Great Expectations", "A Tale of Two Cities", "A Christmas Carol in Prose; Being a Ghost Story of Christmas"],
    );
    assert.deepEqual(calls, []);
  });

  it("lands on Popular in English, most downloaded first once the counts are in", async () => {
    await refreshDownloadCounts();
    const res = await search("?languages=en");
    assert.equal(res.statusCode, 200);
    assert.deepEqual(
      res
        .json()
        .results.slice(0, 4)
        .map((book: { id: number; downloadCount: number }) => [book.id, book.downloadCount]),
      [
        [84, 98012],
        [1342, 87454],
        [11, 61203],
        [64317, 45110],
      ],
    );
  });

  it("keeps the catalog's own sentence for a bad query", async () => {
    const res = await search("?page=0");
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.json(), { error: "Invalid catalog query." });
  });
});

describe("adding a book from Discover", () => {
  const epubUrl = (id: number, base = MIRROR) => `${base}cache/epub/${id}/pg${id}-images-3.epub`;

  it("stores the EPUB from the mirror", async () => {
    const epub = await buildZip([
      ["mimetype", "application/epub+zip"],
      ["META-INF/container.xml", CONTAINER],
      ["OEBPS/content.opf", opf("Great Expectations", "Charles Dickens")],
    ]);
    routes[epubUrl(1400)] = () => new Response(epub);
    calls.length = 0;

    const res = await addBook(1400);
    assert.equal(res.statusCode, 201, res.body);
    const book = res.json();
    assert.equal(book.source, "gutenberg");
    assert.equal(book.sourceId, "1400");
    assert.equal(book.format, "epub");
    assert.deepEqual(calls, [epubUrl(1400)]);
    assert.deepEqual(readFileSync(`${LIBRARY_FILES_DIR}/${book.id}.epub`), epub);
  });

  it("falls back to gutenberg.org when the mirror cannot serve it", async () => {
    routes[epubUrl(98)] = () => new Response("busy", { status: 503 });
    routes[epubUrl(98, ORIGIN)] = () => new Response(Buffer.from("an epub from gutenberg.org"));
    calls.length = 0;

    const res = await addBook(98);
    assert.equal(res.statusCode, 201, res.body);
    assert.deepEqual(calls, [epubUrl(98), epubUrl(98, ORIGIN)]);
    assert.equal(res.json().title, "A Tale of Two Cities");
  });

  it("says Gutenberg could not be reached when no source answers", async () => {
    routes[epubUrl(46)] = () => new Response("busy", { status: 503 });
    routes[epubUrl(46, ORIGIN)] = () => {
      throw new TypeError("fetch failed");
    };
    const res = await addBook(46);
    assert.equal(res.statusCode, 502);
    assert.deepEqual(res.json(), { error: "Couldn't reach Project Gutenberg to download the EPUB. Please retry." });
  });

  it("takes the book from the second source when the first one sends an empty file", async () => {
    routes[epubUrl(1342)] = () => new Response("");
    routes[epubUrl(1342, ORIGIN)] = () => new Response(Buffer.from("an epub from gutenberg.org"));
    calls.length = 0;

    const res = await addBook(1342);
    assert.equal(res.statusCode, 201, res.body);
    assert.deepEqual(calls, [epubUrl(1342), epubUrl(1342, ORIGIN)]);
    const { id } = res.json();
    assert.equal(readFileSync(`${LIBRARY_FILES_DIR}/${id}.epub`, "utf8"), "an epub from gutenberg.org");
  });

  const stored = async () => ({
    rows: await knex("books").orderBy("id").pluck("id"),
    files: readdirSync(LIBRARY_FILES_DIR).sort(),
    covers: existsSync(THUMBNAILS_DIR) ? readdirSync(THUMBNAILS_DIR).sort() : [],
  });

  it("says the file is empty when every source sends an empty one, and leaves nothing behind", async () => {
    routes[epubUrl(1342)] = () => new Response("");
    routes[epubUrl(1342, ORIGIN)] = () => new Response("");
    const before = await stored();
    calls.length = 0;

    const res = await addBook(1342);
    assert.equal(res.statusCode, 422, res.body);
    assert.deepEqual(res.json(), { error: "This file is empty." });
    assert.deepEqual(calls, [epubUrl(1342), epubUrl(1342, ORIGIN)]);
    assert.deepEqual(await stored(), before);
  });

  it("says Gutenberg could not be reached when one source sends an empty file and the other fails", async () => {
    const could = { error: "Couldn't reach Project Gutenberg to download the EPUB. Please retry." };
    for (const [first, second] of [
      [() => new Response(""), () => new Response("busy", { status: 503 })],
      [() => new Response("not found", { status: 404 }), () => new Response("")],
    ] as const) {
      routes[epubUrl(1342)] = first;
      routes[epubUrl(1342, ORIGIN)] = second;
      const res = await addBook(1342);
      assert.equal(res.statusCode, 502, res.body);
      assert.deepEqual(res.json(), could);
    }
  });

  it("refuses a book the catalog lacks, a recording, and a text no source has", async () => {
    calls.length = 0;
    const unknown = await addBook(424242);
    assert.equal(unknown.statusCode, 404);
    assert.deepEqual(unknown.json(), { error: "No Project Gutenberg book #424242." });
    const recording = await addBook(3002);
    assert.equal(recording.statusCode, 422);
    assert.deepEqual(calls, []);

    const missing = await addBook(36);
    assert.equal(missing.statusCode, 422);
    assert.deepEqual(missing.json(), { error: "This book has no EPUB edition to import." });
    assert.deepEqual(calls, [epubUrl(36), epubUrl(36, ORIGIN)]);
  });

  it("writes the row and the cover from the EPUB's own details", async () => {
    const png = await sharp({ create: { width: 60, height: 90, channels: 3, background: "#336699" } })
      .png()
      .toBuffer();
    const epub = await buildZip([
      ["mimetype", "application/epub+zip"],
      ["META-INF/container.xml", CONTAINER],
      ["OEBPS/content.opf", opf("Made Up Voyage", "Nobody Real")],
      ["OEBPS/cover.png", png],
    ]);
    routes[epubUrl(11)] = () => new Response(epub);

    const res = await addBook(11);
    assert.equal(res.statusCode, 201, res.body);
    const { id } = res.json();
    const row = await knex("books").where({ id }).first();
    assert.equal(row.title, "Made Up Voyage");
    assert.equal(row.author, "Nobody Real");
    assert.equal(row.source, "gutenberg");
    assert.equal(row.source_id, "11");
    assert.equal(row.kind, "book");
    assert.equal(row.size_bytes, epub.length);
    assert.ok(existsSync(coverPathFor(id)));
    assert.equal(res.json().hasCover, true);
  });

  it("refuses an EPUB over the size limit", async () => {
    routes[epubUrl(84)] = () => new Response("x", { headers: { "content-length": String(MAX_UPLOAD_BYTES + 1) } });
    const res = await addBook(84);
    assert.equal(res.statusCode, 413);
    assert.deepEqual(res.json(), { error: "The book's EPUB exceeds the size limit." });
  });
});
