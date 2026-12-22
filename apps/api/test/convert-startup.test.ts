import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ConvertStatus } from "@ebook-reader/shared";
import { LIBRARY_FILES_DIR } from "../src/config.js";
import { CONVERT_INTERRUPTED_ERROR, initDatabase } from "../src/db/bootstrap.js";
import { closeDatabase, knex } from "../src/db/knex.js";
import { sweepInterruptedOutputs } from "../src/features/library/convert.service.js";

const STARTED = "2026-12-01T10:00:00.000Z";

async function addBook(columns: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID();
  await knex("books").insert({
    id,
    title: "A book",
    format: "pdf",
    size_bytes: 8,
    progress: 0,
    created_at: STARTED,
    subjects: "[]",
    source: "upload",
    kind: "book",
    ...columns,
  });
  return id;
}

const addConvertedBook = (sourceId: string) => addBook({ format: "epub", converted_from: sourceId });
const bookRow = async (id: string): Promise<Record<string, unknown>> => await knex("books").where({ id }).first();

describe("a start puts right what a stopped server left", () => {
  before(async () => {
    await initDatabase();
  });
  after(async () => {
    await closeDatabase();
  });
  beforeEach(async () => {
    await knex("books").delete();
    rmSync(LIBRARY_FILES_DIR, { recursive: true, force: true });
    mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
  });

  describe("the convert status", () => {
    const stuck: {
      status: ConvertStatus;
      hasConvertedBook: boolean;
      becomes: ConvertStatus;
      error: string | null;
      startedAt: string | null;
    }[] = [
      { status: "none", hasConvertedBook: true, becomes: "ready", error: null, startedAt: STARTED },
      { status: "running", hasConvertedBook: true, becomes: "ready", error: null, startedAt: STARTED },
      { status: "failed", hasConvertedBook: true, becomes: "ready", error: null, startedAt: STARTED },
      { status: "ready", hasConvertedBook: false, becomes: "none", error: null, startedAt: null },
      { status: "poor", hasConvertedBook: false, becomes: "none", error: null, startedAt: null },
      {
        status: "running",
        hasConvertedBook: false,
        becomes: "failed",
        error: CONVERT_INTERRUPTED_ERROR,
        startedAt: STARTED,
      },
    ];
    for (const { status, hasConvertedBook, becomes, error, startedAt } of stuck) {
      it(`"${status}" ${hasConvertedBook ? "with" : "without"} a converted book becomes "${becomes}"`, async () => {
        const id = await addBook({ convert_status: status, convert_error: "old", convert_started_at: STARTED });
        if (hasConvertedBook) await addConvertedBook(id);
        const before = await bookRow(id);
        await initDatabase();
        assert.deepEqual(await bookRow(id), {
          ...before,
          convert_status: becomes,
          convert_error: error,
          convert_started_at: startedAt,
        });
      });
    }

    it("leaves every healthy book as it is, beside stuck ones", async () => {
      const ready = await addBook({ convert_status: "ready", convert_started_at: STARTED });
      const poor = await addBook({ convert_status: "poor", convert_started_at: STARTED });
      const healthy = [
        await addBook(),
        await addBook({ convert_status: "failed", convert_error: "Too large", convert_started_at: STARTED }),
        ready,
        await addConvertedBook(ready),
        poor,
        await addConvertedBook(poor),
      ];
      await addConvertedBook(await addBook({ convert_status: "failed", convert_error: "old" }));
      await addBook({ convert_status: "ready" });
      const before = await Promise.all(healthy.map(bookRow));
      await initDatabase();
      assert.deepEqual(await Promise.all(healthy.map(bookRow)), before);
    });
  });

  describe("the library folder", () => {
    it("loses a marked file whose book was never added, and keeps one whose book was", async () => {
      const source = await addBook();
      const added = await addConvertedBook(source);
      const notAdded = randomUUID();
      const unmarked = `${randomUUID()}.epub`;
      const files = [
        `${source}.pdf`,
        `${added}.epub`,
        `${added}.epub.adding`,
        `${notAdded}.epub`,
        `${notAdded}.epub.adding`,
        `${randomUUID()}.pdf.adding`,
        unmarked,
      ];
      for (const name of files) writeFileSync(join(LIBRARY_FILES_DIR, name), "x");
      assert.equal(await sweepInterruptedOutputs(), 3);
      assert.deepEqual(readdirSync(LIBRARY_FILES_DIR).sort(), [`${source}.pdf`, `${added}.epub`, unmarked].sort());
    });
  });
});
