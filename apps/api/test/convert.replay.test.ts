import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import type { TestApp } from "./harness.js";

// Each path here came out of the models in .claude/skills/verify-conversions. A plain test does its steps, and
// the rule it breaks is a test that is expected to fail: once that one passes, the bug is gone.

const CALIBRE = mkdtempSync(join(tmpdir(), "atrium-fake-calibre-"));
const HOLD = join(CALIBRE, "hold");
writeFileSync(
  join(CALIBRE, "ebook-convert"),
  `#!/bin/sh
while seconds=$(cat "$(dirname "$0")/hold" 2>/dev/null); do sleep "\${seconds:-0.02}" & : > "$2"; wait; done
printf converted > "$2"
`,
  { mode: 0o755 },
);
process.env.PATH = [CALIBRE, process.env.PATH].join(delimiter);

const { buildTestApp } = await import("./harness.js");
const { convertedFileOf, holdConnection, waitFor } = await import("./connection.js");
const { LIBRARY_FILES_DIR } = await import("../src/config.js");
const { knex } = await import("../src/db/knex.js");
const { getBook, getConvertedBook } = await import("../src/db/library-store.js");
const { cancelAllConverts, deleteConversion, inProgressPath, isConverting, startConvert, sweepInterruptedOutputs } =
  await import("../src/features/library/convert.service.js");
const { cancelOrDeleteConversion, deleteBookWithArtifacts } = await import("../src/features/library/service.js");
const { present } = await import("../src/lib/present.js");

type Moment =
  "before the copy is added" | "once the copy is added" | "before the copy is deleted" | "once the copy is deleted";

async function killed(moment: Moment) {
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(new URL("./fixtures/convert-until-killed.ts", import.meta.url)),
      `Killed ${moment}`,
      moment,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const gone = new Promise((resolve) => child.once("close", resolve));
  try {
    for await (const line of createInterface({ input: child.stdout }))
      return JSON.parse(line) as { id: string; convertedBookId: string };
    throw new Error(`the server ended before it was killed ${moment}`);
  } finally {
    child.kill("SIGKILL");
    await gone;
  }
}

describe("a conversion, step by step", () => {
  let t: TestApp;
  let cookie: string;
  let beforeInsert: { id: string; convertedBookId: string };
  let afterInsert: { id: string; convertedBookId: string };
  let beforeDelete: { id: string; convertedBookId: string };
  let afterDelete: { id: string; convertedBookId: string };

  const send = (method: "GET" | "POST" | "DELETE", url: string) => t.app.inject({ method, url, headers: { cookie } });
  const shown = async (id: string) =>
    (await send("GET", `/library/${id}`)).json<{ convertStatus: string; convertedTo: string | null }>();
  const conversionOf = async (id: string) => {
    const { convertStatus, convertedTo } = await shown(id);
    return { convertStatus, convertedTo };
  };
  const row = async (id: string) => present(await getBook(id), "the book");
  const filesNoBookHas = async () => {
    const books = await knex<{ id: string; format: string }>("books").select("id", "format");
    const names = new Set(books.map(({ id, format }) => `${id}.${format}`));
    return readdirSync(LIBRARY_FILES_DIR).filter((name) => !names.has(name));
  };

  const upload = async (title: string) => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 400]);
    const boundary = "----replayboundary";
    const res = await t.app.inject({
      method: "POST",
      url: "/library",
      headers: { cookie, "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${title}.pdf"\r\n` +
            `Content-Type: application/pdf\r\n\r\n`,
        ),
        Buffer.from(await doc.save()),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    });
    assert.equal(res.statusCode, 201, res.body);
    return res.json<{ id: string }>().id;
  };
  const start = async (id: string) => {
    const started = await startConvert(await row(id));
    assert.ok(started.kind === "started", started.kind);
    return started;
  };
  const converted = async (title: string) => {
    const id = await upload(title);
    await start(id);
    await waitFor(() => !isConverting(id), "the conversion");
    assert.equal((await shown(id)).convertStatus, "ready");
    return id;
  };

  before(async () => {
    mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
    beforeInsert = await killed("before the copy is added");
    afterInsert = await killed("once the copy is added");
    beforeDelete = await killed("before the copy is deleted");
    afterDelete = await killed("once the copy is deleted");
    t = await buildTestApp();
    await sweepInterruptedOutputs();
    cookie = await t.signIn("subject-converter");
  });
  after(async () => {
    rmSync(CALIBRE, { recursive: true, force: true });
    await t.close();
  });

  describe("Cancel while the converted book is being added", () => {
    let id: string;

    it("is answered with yes", async () => {
      id = await upload("Cancelled late");
      const started = await start(id);
      const connection = await holdConnection();
      await convertedFileOf(started);
      await connection.waiting(1);
      const cancelled = cancelOrDeleteConversion(id);
      await connection.letGo();
      assert.deepEqual(await cancelled, { ok: true, what: "cancelled" });
      await waitFor(() => !isConverting(id), "the end of the conversion");
    });

    it("no converted book appears after it", async () => {
      assert.equal((await shown(id)).convertedTo, null);
    });
  });

  describe("Cancel in the middle of a conversion", () => {
    it("is answered before the conversion has ended", async () => {
      const id = await upload("Cancelled in the middle");
      writeFileSync(HOLD, "1");
      const { targetFormat } = await start(id);
      await waitFor(() => existsSync(inProgressPath(id, targetFormat)), "the conversion to be at work");
      assert.deepEqual(await cancelOrDeleteConversion(id), { ok: true, what: "cancelled" });
      assert.ok(isConverting(id), "the process still holds its output open");
      rmSync(HOLD);
      await waitFor(() => !isConverting(id), "the end of the conversion");
      assert.deepEqual(await conversionOf(id), { convertStatus: "none", convertedTo: null });
    });
  });

  describe("Cancel while the converted book can't be added", () => {
    it("is answered with yes, and nothing is left", async () => {
      await knex.raw(
        "CREATE TRIGGER fail_converted_insert BEFORE INSERT ON books WHEN NEW.converted_from IS NOT NULL " +
          "BEGIN SELECT RAISE(ABORT, 'forced'); END",
      );
      try {
        const id = await upload("Cancelled and not added");
        const started = await start(id);
        const connection = await holdConnection();
        const file = await convertedFileOf(started);
        await connection.waiting(1);
        const cancelled = cancelOrDeleteConversion(id);
        await connection.letGo();
        assert.deepEqual(await cancelled, { ok: true, what: "cancelled" });
        assert.equal(await getConvertedBook(id), undefined);
        assert.equal(existsSync(file), false);
      } finally {
        await knex.raw("DROP TRIGGER fail_converted_insert");
      }
    });
  });

  describe("the server stops while the converted book is being added", () => {
    it("waits until the book is in the library", async () => {
      const id = await upload("Finished before the end");
      const started = await start(id);
      const connection = await holdConnection();
      await convertedFileOf(started);
      await connection.waiting(1);
      const stopped = cancelAllConverts();
      await connection.letGo();
      assert.equal(await stopped, 0, "no conversion was cancelled");
      assert.equal(isConverting(id), false);
      assert.deepEqual(await conversionOf(id), { convertStatus: "ready", convertedTo: started.convertedBookId });
    });
  });

  describe("Delete while the converted book is being added", () => {
    it("deletes both books", async () => {
      const id = await upload("Deleted late");
      const book = await row(id);
      writeFileSync(HOLD, "");
      const started = await start(id);
      const connection = await holdConnection();
      const deleted = deleteBookWithArtifacts(book, t.app.log);
      await connection.waiting(1);
      rmSync(HOLD);
      await convertedFileOf(started);
      await connection.waiting(2);
      await connection.letGo();
      await deleted;
      await waitFor(() => !isConverting(id), "the end of the conversion");
      assert.equal(await getBook(id), undefined);
      assert.equal(await getBook(started.convertedBookId), undefined);
    });

    it("no converted file is left behind", async () => {
      assert.deepEqual(await filesNoBookHas(), []);
    });
  });

  describe("Convert, Delete and another Convert at the same moment", () => {
    let running = 0;

    it("both conversions are asked for", async () => {
      const [first, second] = [await row(await upload("Deleted at once")), await row(await upload("Converted next"))];
      writeFileSync(HOLD, "");
      const connection = await holdConnection();
      const all = Promise.all([
        deleteBookWithArtifacts(first, t.app.log),
        getBook(second.id).then(() => startConvert(second)),
        startConvert(first),
      ]);
      await connection.letGo();
      await all;
      running = [first, second].filter((book) => isConverting(book.id)).length;
      rmSync(HOLD);
      await waitFor(() => !isConverting(first.id) && !isConverting(second.id), "the end of both");
      assert.ok(running > 0);
    });

    it("one conversion runs at a time", () => {
      assert.equal(running, 1);
    });
  });

  describe("a server that is killed after the converted book was added", () => {
    it("has the converted book after it starts again", async () => {
      assert.equal((await shown(afterInsert.id)).convertedTo, afterInsert.convertedBookId);
      const again = await send("POST", `/library/${afterInsert.id}/convert`);
      assert.equal(again.json<{ id: string }>().id, afterInsert.convertedBookId, "there is nothing to convert");
    });

    it("says that the conversion went well", async () => {
      assert.equal((await shown(afterInsert.id)).convertStatus, "ready");
    });
  });

  describe("a server that is killed just before the converted book is added", () => {
    it("has no converted book after it starts again", async () => {
      assert.equal(await getConvertedBook(beforeInsert.id), undefined);
      assert.equal((await shown(beforeInsert.id)).convertStatus, "failed");
    });

    it("leaves no file behind", async () => {
      const left = (await filesNoBookHas()).filter((name) => name.startsWith(beforeInsert.convertedBookId));
      assert.deepEqual(left, []);
    });
  });

  describe("a server that is killed just before the converted book is deleted", () => {
    it("still has the converted book after it starts again", async () => {
      assert.equal((await shown(beforeDelete.id)).convertedTo, beforeDelete.convertedBookId);
      assert.equal((await shown(beforeDelete.id)).convertStatus, "ready");
    });

    it("can open it", async () => {
      assert.equal((await send("GET", `/library/${beforeDelete.convertedBookId}/file`)).statusCode, 200);
    });
  });

  describe("a server that is killed once the converted book is deleted", () => {
    it("can convert the book again after it starts again", async () => {
      assert.deepEqual(await conversionOf(afterDelete.id), { convertStatus: "none", convertedTo: null });
    });

    it("leaves no file behind", () => {
      const left = readdirSync(LIBRARY_FILES_DIR).filter((name) => name.startsWith(afterDelete.convertedBookId));
      assert.deepEqual(left, []);
    });
  });

  describe("a converted book that is deleted twice, with a new conversion in between", () => {
    it("leaves the new conversion alone", async () => {
      const id = await converted("Deleted twice");
      const copy = present(await getConvertedBook(id), "the converted book");
      await deleteConversion(id, copy);
      writeFileSync(HOLD, "");
      const started = await start(id);
      await deleteConversion(id, copy);
      assert.equal((await shown(id)).convertStatus, "running");
      rmSync(HOLD);
      await waitFor(() => !isConverting(id), "the new conversion");
      assert.deepEqual(await conversionOf(id), { convertStatus: "ready", convertedTo: started.convertedBookId });
      assert.deepEqual(await filesNoBookHas(), []);
    });
  });

  describe("a converted book that is deleted by its own id", () => {
    it("leaves the original, which can be converted again", async () => {
      const id = await converted("Deleted by itself");
      const { convertedTo } = await shown(id);
      assert.equal((await send("DELETE", `/library/${convertedTo}`)).statusCode, 204);
      assert.deepEqual(await conversionOf(id), { convertStatus: "none", convertedTo: null });
      assert.equal((await send("GET", `/library/${id}/file`)).statusCode, 200);
      assert.deepEqual(await filesNoBookHas(), []);
    });
  });

  describe("a converted book whose status can't be written", () => {
    let id: string;

    it("isn't added, and nothing is kept for later", async () => {
      await knex.raw(
        "CREATE TRIGGER fail_ready BEFORE UPDATE OF convert_status ON books WHEN NEW.convert_status = 'ready' " +
          "BEGIN SELECT RAISE(ABORT, 'forced'); END",
      );
      try {
        id = await upload("Not written");
        await start(id);
        await waitFor(() => !isConverting(id), "the end of the conversion");
      } finally {
        await knex.raw("DROP TRIGGER fail_ready");
      }
      assert.deepEqual(await conversionOf(id), { convertStatus: "failed", convertedTo: null });
      assert.deepEqual(await filesNoBookHas(), []);
      assert.equal((await send("DELETE", `/library/${id}/convert`)).statusCode, 404, "there is nothing to delete");
      await converted("Converted afterwards");
    });

    it("does not call a book ready that has no converted copy", async () => {
      const { convertStatus, convertedTo } = await shown(id);
      assert.equal(convertStatus === "ready", convertedTo !== null);
    });
  });

  describe("converting again with ?force=1 while another book is converting", () => {
    let id: string;

    it("is answered with the converted book", async () => {
      id = await converted("Converted twice");
      const { convertedTo } = await shown(id);
      const other = await upload("Converting now");
      writeFileSync(HOLD, "");
      await start(other);
      const res = await send("POST", `/library/${id}/convert?force=1`);
      rmSync(HOLD);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json<{ id: string }>().id, convertedTo);
      await waitFor(() => !isConverting(other), "the other conversion");
    });

    it("keeps the converted book", async () => {
      assert.notEqual((await shown(id)).convertedTo, null);
    });
  });
});
