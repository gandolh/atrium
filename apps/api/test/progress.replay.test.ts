import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

interface Place {
  locator: string | null;
  lastReadAt: string | null;
}

const BOOK = "a-book-whose-page-turns-arrive-late";

// The paths that `.claude/skills/verify-reading-place` finds, on the real route. A rule that the code breaks today is
// marked `expectFailure`: it turns red on the day the fix lands, and the mark comes off then.
describe("page turns of one device that arrive late", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-slow-network");
    await knex("books").insert({
      id: BOOK,
      title: "A slow network",
      format: "pdf",
      kind: "book",
      size_bytes: 16,
      created_at: "2026-12-01T08:00:00.000Z",
      source: "upload",
      subjects: "[]",
    });
  });
  after(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await knex("reading_progress").where({ book_id: BOOK }).del();
  });

  async function arrives(page: number, readAt?: string): Promise<Place> {
    const res = await t.app.inject({
      method: "PATCH",
      url: `/library/${BOOK}/progress`,
      headers: { cookie },
      payload: { progress: page / 100, locator: String(page), readAt },
    });
    assert.equal(res.statusCode, 200, res.body);
    return res.json<Place>();
  }

  async function kept(): Promise<string | null> {
    const res = await t.app.inject({ method: "GET", url: `/library/${BOOK}`, headers: { cookie } });
    return res.json<Place>().locator;
  }

  describe("page 6 and then page 7 are turned with a network, and the write of page 7 arrives first", () => {
    beforeEach(async () => {
      assert.equal((await arrives(7)).locator, "7");
      assert.equal((await arrives(6)).locator, "6", "the answer to the earlier page turn says that the server took it");
    });

    it("the server holds the page that was turned first", async () => {
      assert.equal(await kept(), "6");
    });

    it("keeps the page that was turned last", { expectFailure: true }, async () => {
      assert.equal(await kept(), "7");
    });
  });

  describe("the write of page 6 arrives after page 7 was turned, and page 7 goes later with the time it was read", () => {
    let answer: Place;

    beforeEach(async () => {
      const first = await arrives(6);
      const turnedBeforeThat = new Date(Date.parse(first.lastReadAt ?? "") - 5000).toISOString();
      answer = await arrives(7, turnedBeforeThat);
    });

    it("the server answers with page 6, which the device then takes for its place", async () => {
      assert.equal(answer.locator, "6");
      assert.equal(await kept(), "6");
    });

    it("keeps the later page of the same device", { expectFailure: true }, async () => {
      assert.equal(await kept(), "7");
    });
  });
});
