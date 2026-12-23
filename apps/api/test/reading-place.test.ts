import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

interface Place {
  locator: string | null;
  progress: number;
  lastReadAt: string | null;
}

const BOOK = "a-book-read-on-two-devices";
const at = (time: string) => `2026-12-01T${time}Z`;

describe("a reading place sent later than it was read", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-two-devices");
    await knex("books").insert({
      id: BOOK,
      title: "Two devices",
      format: "pdf",
      kind: "book",
      size_bytes: 16,
      created_at: at("08:00:00.000"),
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

  async function send(page: number, readAt?: string): Promise<Place> {
    const res = await t.app.inject({
      method: "PATCH",
      url: `/library/${BOOK}/progress`,
      headers: { cookie },
      payload: { progress: page / 100, locator: String(page), readAt },
    });
    assert.equal(res.statusCode, 200, res.body);
    return res.json<Place>();
  }

  async function kept(): Promise<Place> {
    const res = await t.app.inject({ method: "GET", url: `/library/${BOOK}`, headers: { cookie } });
    return res.json<Place>();
  }

  function assertPlace(place: Place, page: number, lastReadAt: string): void {
    const { locator, progress, lastReadAt: time } = place;
    assert.deepEqual({ locator, progress, time }, { locator: String(page), progress: page / 100, time: lastReadAt });
  }

  // A minute is room for a clock that is set while the test runs.
  function assertReadNow({ locator, lastReadAt }: Place, page: number): void {
    assert.equal(locator, String(page));
    assert.ok(Math.abs(Date.parse(lastReadAt ?? "") - Date.now()) < 60_000, `${lastReadAt} is now`);
  }

  it("gives way to one that was read later, and the answer is that one", async () => {
    await send(20, at("11:00:00.500"));
    assertPlace(await send(5, at("10:00:00.000")), 20, at("11:00:00.500"));
    assertPlace(await send(6, at("11:00:00")), 20, at("11:00:00.500"));
    assertPlace(await kept(), 20, at("11:00:00.500"));
  });

  it("replaces one that was read earlier, with the time it was read", async () => {
    await send(20, at("11:00:00.000"));
    assertPlace(await send(5, at("12:00:00.000")), 5, at("12:00:00.000"));
    assertPlace(await kept(), 5, at("12:00:00.000"));
  });

  it("counts as read now when its time is still to come", async () => {
    await send(20, at("11:00:00.000"));
    assertReadNow(await send(5, "2999-01-01T00:00:00.000Z"), 5);
  });

  it("without a time counts as read now, over any other", async () => {
    await send(20);
    await knex("reading_progress").where({ book_id: BOOK }).update({ updated_at: "2999-01-01T00:00:00.000Z" });
    assertReadNow(await send(5), 5);
  });

  it("is refused when its time isn't one", async () => {
    const res = await t.app.inject({
      method: "PATCH",
      url: `/library/${BOOK}/progress`,
      headers: { cookie },
      payload: { progress: 0.5, locator: "50", readAt: "yesterday" },
    });
    assert.equal(res.statusCode, 400);
    assert.equal((await kept()).locator, null);
  });
});
