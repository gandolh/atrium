import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import type { FileType } from "@ebook-reader/shared";
import { knex } from "../src/db/knex.js";
import { filePathFor } from "../src/lib/paths.js";

const pool = knex.client.pool as { numPendingAcquires(): number };

export async function waitFor(check: () => boolean | Promise<boolean>, what: string, ms = 30_000): Promise<void> {
  const end = performance.now() + ms;
  while (!(await check())) {
    assert.ok(performance.now() < end, `timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

// The pool has one connection and hands it out in the order it was asked for. Holding it stops every statement
// of the server, and letting it go for one turn runs the statements that wait by then.
export async function holdConnection() {
  let held = await knex.transaction();
  const waiting = (statements: number) =>
    waitFor(() => pool.numPendingAcquires() >= statements, `${statements} statements that wait for the connection`);
  const letOneThrough = async () => {
    await waiting(1);
    const next = knex.transaction();
    await held.rollback();
    held = await next;
  };
  return {
    waiting,
    async letThrough(turns: number) {
      for (let i = 0; i < turns; i++) await letOneThrough();
      await waiting(1);
    },
    async letThroughUntil(check: () => boolean) {
      while (!check()) await letOneThrough();
    },
    letGo: () => held.rollback(),
  };
}

export async function convertedFileOf(started: { convertedBookId: string; targetFormat: FileType }): Promise<string> {
  const file = filePathFor(started.convertedBookId, started.targetFormat);
  await waitFor(() => existsSync(file), "the converted file");
  return file;
}
