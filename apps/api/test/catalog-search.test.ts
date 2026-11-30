import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  catalogColumns,
  createCsvReader,
  importCatalogCsv,
  toCatalogEntry,
} from "../src/features/catalog/catalog-csv.js";
import { searchCatalog } from "../src/features/catalog/service.js";
import { createCatalogFile, openCatalogStore, type CatalogStore } from "../src/features/catalog/store.js";

// The catalog copy built from a fixture: thirteen real rows of Gutenberg's
// pg_catalog.csv (CRLF, a two-line title, a `""` quote, an illustrator, a
// two-language book, a recording), imported into a fresh catalog.db.

const FIXTURE_CSV = readFileSync(new URL("fixtures/catalog/pg_catalog.csv", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "atrium-catalog-search-"));
after(() => rmSync(dir, { recursive: true, force: true }));

async function* chunked(bytes: Buffer, size: number): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}

/** A new catalog file from gzipped CSV bytes, fed in small chunks so records span them. */
async function buildCopy(name: string, csv: Buffer): Promise<{ path: string; books: number }> {
  const path = join(dir, name);
  const writer = createCatalogFile(path);
  try {
    await importCatalogCsv(chunked(gzipSync(csv), 97), writer);
  } catch (err) {
    writer.close();
    throw err;
  }
  return { path, books: writer.finish("2026-11-30T12:00:00.000Z") };
}

const ids = (store: CatalogStore, params: Parameters<typeof searchCatalog>[0]) => {
  const result = searchCatalog(params, store);
  assert.ok(result.ok);
  return result.data.results.map((book) => book.id);
};

describe("the catalog CSV reader", () => {
  it("reads quotes, doubled quotes, line breaks inside quotes and CRLF, cut anywhere", () => {
    const text = 'a,"b, ""c""",d\r\n"two\r\nlines",,x\r\n\r\nlast,"q"';
    for (let size = 1; size <= text.length; size++) {
      const reader = createCsvReader();
      const records: string[][] = [];
      for (let at = 0; at < text.length; at += size) records.push(...reader.push(text.slice(at, at + size)));
      records.push(...reader.end());
      assert.deepEqual(
        records,
        [
          ["a", 'b, "c"', "d"],
          ["two\r\nlines", "", "x"],
          ["last", "q"],
        ],
        `chunks of ${size}`,
      );
    }
  });

  it("refuses text that ends inside a quote", () => {
    const reader = createCsvReader();
    reader.push('a,"open');
    assert.throws(() => reader.end(), /quoted field/);
  });

  it("keeps creators without their dates, drops contributors, and puts a title on one line", () => {
    const [header, ...records] = createCsvReader().push(FIXTURE_CSV.toString("utf8"));
    assert.ok(header);
    const columns = catalogColumns(header);
    const entries = new Map(
      records.map((record) => toCatalogEntry(record, columns)).flatMap((entry) => (entry ? [[entry.id, entry]] : [])),
    );
    assert.deepEqual(entries.get(46)?.authors, ["Dickens, Charles"]);
    assert.deepEqual(entries.get(417)?.authors, ["Luther, Martin"]);
    assert.deepEqual(entries.get(417)?.languages, ["de", "en"]);
    assert.deepEqual(entries.get(3002)?.authors, []);
    assert.equal(entries.get(63)?.title, 'The Number "e"');
    assert.equal(
      entries.get(2)?.title,
      "The United States Bill of Rights: The Ten Original Amendments to the Constitution of the United States",
    );
    assert.equal(entries.get(36)?.authors[0], "Wells, H. G. (Herbert George)");
  });

  it("refuses a feed without a column it reads, or with no books", async () => {
    await assert.rejects(
      buildCopy("no-title.db", Buffer.from("Text#,Type,Issued\r\n1,Text,2000-01-01\r\n")),
      /"Title"/,
    );
    await assert.rejects(buildCopy("empty.db", FIXTURE_CSV.subarray(0, FIXTURE_CSV.indexOf("\n") + 1)), /no books/);
  });

  it("refuses bytes that are not gzip", async () => {
    const writer = createCatalogFile(join(dir, "not-gzip.db"));
    await assert.rejects(importCatalogCsv(chunked(FIXTURE_CSV, 100), writer));
    writer.close();
  });
});

describe("searching the catalog copy", () => {
  let store: CatalogStore;

  before(async () => {
    const { path, books } = await buildCopy("catalog.db", FIXTURE_CSV);
    assert.equal(books, 13);
    store = openCatalogStore(path);
  });
  after(() => store.close());

  it("finds an author's books by the start of a word, in title or author", () => {
    assert.deepEqual(ids(store, { q: "dickens", sort: "ascending" }), [46, 98, 1400]);
    assert.deepEqual(ids(store, { q: "dick", sort: "ascending" }), [46, 98, 1400]);
    assert.deepEqual(ids(store, { q: "great", sort: "ascending" }), [1400, 64317]);
    // Every word must match.
    assert.deepEqual(ids(store, { q: "great dickens" }), [1400]);
    // Case and accents fold.
    assert.deepEqual(ids(store, { q: "MISERABLES" }), [17489]);
  });

  it("matches nothing for a query with no word in it, and never reads it as FTS syntax", () => {
    assert.deepEqual(ids(store, { q: "!!" }), []);
    assert.deepEqual(ids(store, { q: 'dickens* "' }), [1400, 98, 46]);
  });

  it("filters by a topic phrase in subjects or bookshelves", () => {
    assert.deepEqual(ids(store, { topic: "Science fiction", sort: "ascending" }), [36, 84]);
    // Bookshelves count too: Alice and the Christmas Carol sit on Children's Literature.
    assert.deepEqual(ids(store, { topic: "children", sort: "ascending" }), [11, 46]);
    assert.deepEqual(ids(store, { q: "wells", topic: "science fiction" }), [36]);
  });

  it("filters by any of a list of languages", () => {
    assert.deepEqual(ids(store, { languages: "fr" }), [17489]);
    assert.deepEqual(ids(store, { languages: "de", sort: "ascending" }), [417]);
    assert.deepEqual(ids(store, { languages: "fr,de", sort: "ascending" }), [417, 17489]);
    assert.equal(ids(store, { languages: "en" }).length, 12);
  });

  it("maps a row to the wire shape, with the EPUB and cover only for a text", () => {
    const result = searchCatalog({ q: "carol" }, store);
    assert.ok(result.ok);
    assert.deepEqual(result.data, {
      count: 1,
      nextPage: null,
      results: [
        {
          id: 46,
          title: "A Christmas Carol in Prose; Being a Ghost Story of Christmas",
          authors: ["Dickens, Charles"],
          subjects: [
            "Christmas stories",
            "London (England) -- Fiction",
            "Poor families -- Fiction",
            "Ghost stories",
            "Misers -- Fiction",
            "Sick children -- Fiction",
            "Scrooge, Ebenezer (Fictitious character) -- Fiction",
          ],
          languages: ["en"],
          coverUrl: "https://gutenberg.pglaf.org/cache/epub/46/pg46.cover.medium.jpg",
          downloadCount: 0,
          epubAvailable: true,
        },
      ],
    });
    const recording = searchCatalog({ q: "society" }, store);
    assert.ok(recording.ok);
    assert.equal(recording.data.results[0]?.epubAvailable, false);
    assert.equal(recording.data.results[0]?.coverUrl, null);
  });

  it("sorts by id both ways, and Popular by newest until counts arrive, then by downloads", () => {
    const all = [2, 11, 36, 46, 63, 84, 98, 417, 1342, 1400, 3002, 17489, 64317];
    assert.deepEqual(ids(store, { sort: "ascending" }), all);
    assert.deepEqual(ids(store, { sort: "descending" }), [...all].reverse());
    assert.deepEqual(ids(store, {}), [...all].reverse());
    assert.deepEqual(ids(store, { sort: "popular" }), [...all].reverse());

    store.setDownloadCounts(
      new Map([
        [84, 98012],
        [1342, 87454],
        [11, 61203],
      ]),
      "2026-11-30T13:00:00.000Z",
    );
    assert.equal(store.countsImportedAt(), "2026-11-30T13:00:00.000Z");
    const popular = ids(store, { languages: "en" });
    assert.deepEqual(popular.slice(0, 3), [84, 1342, 11]);
    // The rest have no count and follow by id.
    assert.deepEqual(popular.slice(3), [2, 36, 46, 63, 98, 417, 1400, 3002, 64317]);
    assert.deepEqual(ids(store, { q: "dickens" }), [46, 98, 1400]);
  });
});

describe("paging the catalog copy", () => {
  let store: CatalogStore;

  before(async () => {
    // The fixture plus forty generated poems, so a search spans two pages of 32.
    const poems = Array.from(
      { length: 40 },
      (_, n) => `${90001 + n},Text,2026-01-01,Poems ${n + 1},en,"Poet, Example, 1900-1950",Poetry,PR,Poetry\r\n`,
    );
    const { path } = await buildCopy("paged.db", Buffer.concat([FIXTURE_CSV, Buffer.from(poems.join(""))]));
    store = openCatalogStore(path);
  });
  after(() => store.close());

  it("answers 32 a page, the total, and the next page until the last", () => {
    const first = searchCatalog({ q: "poems", sort: "ascending" }, store);
    assert.ok(first.ok);
    assert.equal(first.data.count, 40);
    assert.equal(first.data.results.length, 32);
    assert.equal(first.data.results[0]?.id, 90001);
    assert.equal(first.data.nextPage, 2);

    const second = searchCatalog({ q: "poems", sort: "ascending", page: 2 }, store);
    assert.ok(second.ok);
    assert.deepEqual(
      second.data.results.map((book) => book.id),
      Array.from({ length: 8 }, (_, n) => 90033 + n),
    );
    assert.equal(second.data.nextPage, null);

    const beyond = searchCatalog({ q: "poems", page: 3 }, store);
    assert.ok(beyond.ok);
    assert.deepEqual(beyond.data, { results: [], count: 40, nextPage: null });
  });
});
