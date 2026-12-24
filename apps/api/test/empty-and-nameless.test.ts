import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { INBOX_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { scanInbox } from "../src/features/library/index.js";
import { buildTestApp, type TestApp } from "./harness.js";
import { buildZip, CONTAINER } from "./zip-builder.js";

const entries = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const rows = () => knex("books").select("*");

const epub = (metadata: string) =>
  buildZip([
    ["mimetype", "application/epub+zip"],
    ["META-INF/container.xml", CONTAINER],
    [
      "OEBPS/content.opf",
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">${metadata}</metadata><manifest/></package>`,
    ],
  ]);

describe("a book has a name, and an empty file is refused", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-shelver");
    mkdirSync(INBOX_DIR, { recursive: true });
  });
  afterEach(async () => {
    await knex("books").delete();
    for (const dir of [INBOX_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR]) {
      for (const name of entries(dir)) rmSync(join(dir, name), { recursive: true, force: true });
    }
  });
  after(async () => {
    await t.close();
  });

  const upload = (filename: string, bytes: Buffer) =>
    t.app.inject({
      method: "POST",
      url: "/library",
      headers: { cookie, "content-type": "multipart/form-data; boundary=xx" },
      payload: Buffer.concat([
        Buffer.from(`--xx\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n\r\n`),
        bytes,
        Buffer.from("\r\n--xx--\r\n"),
      ]),
    });

  for (const [label, text] of [
    ["empty", ""],
    ["all spaces", "   "],
  ] as const) {
    it(`takes the file's name and no author, series or subject when they are ${label}`, async () => {
      const bytes = await epub(
        `<dc:title>${text}</dc:title><dc:creator>${text}</dc:creator><dc:subject>${text}</dc:subject>` +
          `<meta name="calibre:series" content="${text}"/><meta name="calibre:series_index" content="2"/>` +
          `<meta property="belongs-to-collection">${text}</meta>`,
      );
      const res = await upload("Invented Tale.epub", bytes);
      assert.equal(res.statusCode, 201, res.body);
      const { title, author, series, seriesIndex, subjects } = res.json();
      assert.deepEqual(
        { title, author, series, seriesIndex, subjects },
        { title: "Invented Tale", author: null, series: null, seriesIndex: null, subjects: [] },
      );
    });
  }

  it("refuses an empty upload and leaves no row, file or marker", async () => {
    const res = await upload("Invented Nothing.epub", Buffer.alloc(0));
    assert.equal(res.statusCode, 400, res.body);
    assert.deepEqual(res.json(), { error: "This file is empty." });
    assert.deepEqual(await rows(), []);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
    assert.deepEqual(entries(THUMBNAILS_DIR), []);
  });

  it("moves an empty file in the inbox to rejected/ and says why", async () => {
    const path = join(INBOX_DIR, "Invented Nothing.epub");
    writeFileSync(path, "");
    const aMinuteAgo = new Date(Date.now() - 60_000);
    utimesSync(path, aMinuteAgo, aMinuteAgo);
    const warned: unknown[] = [];
    const log = { ...t.app.log, info: () => {}, warn: (fields: unknown) => warned.push(fields) };

    await scanInbox(log);

    assert.deepEqual(await rows(), []);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
    assert.deepEqual(entries(INBOX_DIR), ["rejected"]);
    assert.deepEqual(entries(join(INBOX_DIR, "rejected")), ["Invented Nothing.epub"]);
    assert.deepEqual(warned, [{ file: "Invented Nothing.epub", reason: "empty file" }]);
  });
});
