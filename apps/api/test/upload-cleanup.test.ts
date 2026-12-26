import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import Database from "better-sqlite3";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { DB_PATH, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { sweepInterruptedOutputs } from "../src/features/library/convert.service.js";
import { buildTestApp, type TestApp } from "./harness.js";

const BOUNDARY = "----atriumcleanupboundary";
const head = (filename: string, type: string) =>
  Buffer.from(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${type}\r\n\r\n`,
  );
const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
const multipartHeaders = { "content-type": `multipart/form-data; boundary=${BOUNDARY}` };

const entries = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function eventually(check: () => boolean, ms = 3000): Promise<boolean> {
  for (const end = performance.now() + ms; performance.now() < end; await sleep(25)) {
    if (check()) return true;
  }
  return check();
}

async function fixturePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 400]).drawText("cleanup fixture", {
    x: 40,
    y: 340,
    size: 18,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  return Buffer.from(await doc.save());
}

const failInserts = () =>
  knex.raw("CREATE TRIGGER fail_book_insert BEFORE INSERT ON books BEGIN SELECT RAISE(ABORT, 'forced'); END");
const allowInserts = () => knex.raw("DROP TRIGGER IF EXISTS fail_book_insert");

describe("an upload that does not finish leaves nothing behind", () => {
  let t: TestApp;
  let cookie: string;
  let pdf: Buffer;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-uploader");
    pdf = await fixturePdf();
  });
  after(async () => {
    await t.close();
  });

  it("a client that drops mid-upload leaves no file", async () => {
    await t.app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = t.app.server.address() as AddressInfo;
    const before = entries(LIBRARY_FILES_DIR);

    const req = request({
      host: "127.0.0.1",
      port,
      method: "POST",
      path: "/library",
      headers: { cookie, ...multipartHeaders, "content-length": String(8 * 1024 * 1024) },
    });
    req.on("error", () => undefined);
    req.write(head("big.pdf", "application/pdf"));
    req.write(Buffer.alloc(1024 * 1024, 0x41));

    const writing = await eventually(() => entries(LIBRARY_FILES_DIR).some((n) => n.endsWith(".pdf.uploading")));
    assert.ok(writing, `no in-progress file appeared: ${entries(LIBRARY_FILES_DIR).join(", ")}`);
    assert.ok(!entries(LIBRARY_FILES_DIR).some((n) => !before.includes(n) && n.endsWith(".pdf")));

    req.destroy();
    const clean = await eventually(() => entries(LIBRARY_FILES_DIR).join() === before.join());
    assert.ok(
      clean,
      `left behind: ${entries(LIBRARY_FILES_DIR)
        .filter((n) => !before.includes(n))
        .join(", ")}`,
    );
  });

  it("a failing insert leaves no file and no cover", async () => {
    const files = entries(LIBRARY_FILES_DIR);
    const covers = entries(THUMBNAILS_DIR);
    await failInserts();
    try {
      const res = await t.app.inject({
        method: "POST",
        url: "/library",
        headers: { cookie, ...multipartHeaders },
        payload: Buffer.concat([head("fixture.pdf", "application/pdf"), pdf, tail]),
      });
      assert.equal(res.statusCode, 500, res.body);
    } finally {
      await allowInserts();
    }
    assert.deepEqual(entries(LIBRARY_FILES_DIR), files);
    assert.deepEqual(entries(THUMBNAILS_DIR), covers);
  });

  it("a normal upload still lands under its final name with its cover", async () => {
    const res = await t.app.inject({
      method: "POST",
      url: "/library",
      headers: { cookie, ...multipartHeaders },
      payload: Buffer.concat([head("fixture.pdf", "application/pdf"), pdf, tail]),
    });
    assert.equal(res.statusCode, 201, res.body);
    const { id } = res.json();
    assert.ok(entries(LIBRARY_FILES_DIR).includes(`${id}.pdf`));
    assert.ok(entries(THUMBNAILS_DIR).some((n) => n.startsWith(id)));
    assert.ok(!entries(LIBRARY_FILES_DIR).some((n) => n.endsWith(".uploading")));
  });

  it("a server killed before the row leaves nothing the next start doesn't remove", async () => {
    mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
    const before = entries(LIBRARY_FILES_DIR);
    const service = new URL("../src/features/library/service.ts", import.meta.url).href;
    // Another process holds the database, so the child waits at its row with the file already under its own name.
    const db = new Database(DB_PATH);
    db.exec("BEGIN IMMEDIATE");
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "--eval",
        `import { Readable } from "node:stream";
         const { importBook } = await import(${JSON.stringify(service)});
         await importBook({ open: () => Readable.from([Buffer.from("not really an epub")]), isWhole: () => true,
           filename: "Made Up.epub", format: "epub", source: "gutenberg", sourceId: "5", log: { warn() {} } });`,
      ],
      { stdio: "inherit" },
    );
    const exited = once(child, "exit");
    try {
      const named = () => entries(LIBRARY_FILES_DIR).some((n) => !before.includes(n) && n.endsWith(".epub"));
      assert.ok(await eventually(named, 30_000), "the child never got as far as its row");
      child.kill("SIGKILL");
      const [, signal] = await exited;
      assert.equal(signal, "SIGKILL");
    } finally {
      child.kill("SIGKILL");
      db.exec("ROLLBACK");
      db.close();
    }

    await sweepInterruptedOutputs();

    assert.deepEqual(entries(LIBRARY_FILES_DIR), before);
  });

  describe("the catalog import", () => {
    const realFetch = globalThis.fetch;
    const epubUrl = "https://gutenberg.pglaf.org/cache/epub/99999/pg99999-images-3.epub";

    before(() => {
      globalThis.fetch = async (input: string | URL | Request) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url === epubUrl) return new Response(Buffer.from("not really an epub"));
        return realFetch(input);
      };
    });
    after(() => {
      globalThis.fetch = realFetch;
    });

    const importBook = () =>
      t.app.inject({ method: "POST", url: "/library/import", headers: { cookie }, payload: { gutenbergId: 99999 } });

    it("a failing insert leaves no file", async () => {
      const files = entries(LIBRARY_FILES_DIR);
      await failInserts();
      try {
        const res = await importBook();
        assert.equal(res.statusCode, 500, res.body);
      } finally {
        await allowInserts();
      }
      assert.deepEqual(entries(LIBRARY_FILES_DIR), files);
    });

    it("a normal import still stores its file", async () => {
      const res = await importBook();
      assert.equal(res.statusCode, 201, res.body);
      assert.ok(entries(LIBRARY_FILES_DIR).includes(`${res.json().id}.epub`));
    });
  });
});

describe("the boot sweep reclaims an upload a dead process left", () => {
  it("removes <uuid>.<ext>.uploading and nothing else", async () => {
    mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
    const orphan = `${randomUUID()}.pdf.uploading`;
    const kept = [`${randomUUID()}.pdf`, "notes.txt.uploading", `${randomUUID()}.uploading`];
    for (const name of [orphan, ...kept]) writeFileSync(join(LIBRARY_FILES_DIR, name), "x");

    const removed = await sweepInterruptedOutputs();

    assert.equal(removed, 1);
    const left = entries(LIBRARY_FILES_DIR);
    assert.ok(!left.includes(orphan));
    for (const name of kept) assert.ok(left.includes(name), `${name} was removed`);
  });
});
