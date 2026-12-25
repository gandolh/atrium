import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { libraryBookSchema } from "@ebook-reader/shared";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

interface Place {
  locator: string | null;
  progress: number;
  lastReadAt: string | null;
  turn?: number;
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

  // A page turn goes with the id of the device and that device's count of page turns. The server orders the page turns of
  // one device by the count, and compares times only between devices.
  describe("a page turn that says which one of its device it is", () => {
    interface Sender {
      device?: string;
      turn?: number;
      readAt?: string;
    }

    async function turned(page: number, sender: Sender = {}): Promise<Place> {
      const res = await t.app.inject({
        method: "PATCH",
        url: `/library/${BOOK}/progress`,
        headers: { cookie },
        payload: { progress: page / 100, locator: String(page), ...sender },
      });
      assert.equal(res.statusCode, 200, res.body);
      return res.json<Place>();
    }

    describe("from the device the server's place is from", () => {
      beforeEach(async () => {
        await turned(20, { device: "phone", turn: 5, readAt: at("11:00:00.000") });
      });

      it("changes nothing with a lower count, even with a later time, and the answer is the place the server has", async () => {
        assertPlace(await turned(4, { device: "phone", turn: 4, readAt: at("12:00:00.000") }), 20, at("11:00:00.000"));
        assertPlace(await kept(), 20, at("11:00:00.000"));
      });

      it("changes nothing with a lower count and no time", async () => {
        assertPlace(await turned(4, { device: "phone", turn: 4 }), 20, at("11:00:00.000"));
        assertPlace(await kept(), 20, at("11:00:00.000"));
      });

      it("changes nothing with the same count", async () => {
        assertPlace(await turned(21, { device: "phone", turn: 5, readAt: at("12:00:00.000") }), 20, at("11:00:00.000"));
        assertPlace(await turned(21, { device: "phone", turn: 5 }), 20, at("11:00:00.000"));
      });

      it("replaces it with a higher count and an earlier time, and the time stays the later of the two", async () => {
        assertPlace(await turned(21, { device: "phone", turn: 6, readAt: at("10:00:00.000") }), 21, at("11:00:00.000"));
        assertPlace(await kept(), 21, at("11:00:00.000"));
      });

      it("replaces it with a higher count and a later time, which is its time then", async () => {
        assertPlace(await turned(21, { device: "phone", turn: 6, readAt: at("12:00:00.000") }), 21, at("12:00:00.000"));
      });

      it("replaces it with a higher count and no time, and keeps the later time when the server's clock was set back", async () => {
        await knex("reading_progress").where({ book_id: BOOK }).update({ updated_at: "2999-01-01T00:00:00.000Z" });
        assertPlace(await turned(21, { device: "phone", turn: 6 }), 21, "2999-01-01T00:00:00.000Z");
      });

      it("takes a page turn after the count was passed on: the same count changes nothing, the next one does", async () => {
        await turned(21, { device: "phone", turn: 6 });
        assert.equal((await turned(4, { device: "phone", turn: 6 })).locator, "21");
        assert.equal((await turned(22, { device: "phone", turn: 7 })).locator, "22");
      });
    });

    describe("from another device", () => {
      beforeEach(async () => {
        await turned(20, { device: "phone", turn: 5, readAt: at("11:00:00.000") });
      });

      it("replaces the place without a time, whatever its count is", async () => {
        assert.equal((await turned(7, { device: "tablet", turn: 1 })).locator, "7");
      });

      it("gives way with an earlier time, whatever its count is", async () => {
        assertPlace(
          await turned(7, { device: "tablet", turn: 900, readAt: at("10:00:00.000") }),
          20,
          at("11:00:00.000"),
        );
      });

      it("replaces the place with a later time, and that is its time", async () => {
        assertPlace(await turned(7, { device: "tablet", turn: 1, readAt: at("12:00:00.000") }), 7, at("12:00:00.000"));
      });

      it("leaves its own id and count with the place: its earlier page turn then changes nothing", async () => {
        await turned(7, { device: "tablet", turn: 3, readAt: at("12:00:00.000") });
        assertPlace(await turned(6, { device: "tablet", turn: 2 }), 7, at("12:00:00.000"));
      });

      it("leaves the first device as another one: its next page turn is compared by its time", async () => {
        await turned(7, { device: "tablet", turn: 3, readAt: at("12:00:00.000") });
        assertPlace(await turned(21, { device: "phone", turn: 6, readAt: at("11:30:00.000") }), 7, at("12:00:00.000"));
      });

      it("that gave way leaves the place with the device it is from", async () => {
        await turned(7, { device: "tablet", turn: 900, readAt: at("10:00:00.000") });
        assertPlace(await turned(4, { device: "phone", turn: 4 }), 20, at("11:00:00.000"));
      });
    });

    describe("from a browser whose stored places were cleared, which has a new id and counts from one", () => {
      it("is taken, though the place is from a higher count of the id before", async () => {
        await turned(20, { device: "phone", turn: 50 });
        assert.equal((await turned(21, { device: "phone-after-clearing", turn: 1 })).locator, "21");
        assert.equal((await kept()).locator, "21");
      });
    });

    describe("without an id and a count, as a web app from before sends it", () => {
      beforeEach(async () => {
        await turned(20, { device: "phone", turn: 5, readAt: at("11:00:00.000") });
      });

      it("replaces the place without a time", async () => {
        assert.equal((await turned(7)).locator, "7");
      });

      it("gives way with an earlier time and replaces with a later one", async () => {
        assertPlace(await turned(7, { readAt: at("10:00:00.000") }), 20, at("11:00:00.000"));
        assertPlace(await turned(8, { readAt: at("12:00:00.000") }), 8, at("12:00:00.000"));
      });

      it("leaves the place from no device: an earlier page turn of the device before is compared by its time", async () => {
        await turned(8, { readAt: at("12:00:00.000") });
        assertPlace(await turned(4, { device: "phone", turn: 4, readAt: at("13:00:00.000") }), 4, at("13:00:00.000"));
      });

      it("counts as none when only one of the two is sent", async () => {
        assert.equal((await turned(7, { device: "phone" })).locator, "7");
        assert.equal((await turned(6, { turn: 1 })).locator, "6");
      });
    });

    describe("the count of the place the server has, in the answer", () => {
      beforeEach(async () => {
        await turned(20, { device: "phone", turn: 5, readAt: at("11:00:00.000") });
      });

      it("is there for the device the place is from, whether its page was taken or not", async () => {
        assert.equal((await turned(4, { device: "phone", turn: 4 })).turn, 5);
        assert.equal((await turned(21, { device: "phone", turn: 5 })).turn, 5);
        assert.equal((await turned(22, { device: "phone", turn: 9 })).turn, 9);
      });

      it("isn't there for another device, nor its id, until the place is its own", async () => {
        const gaveWay = await turned(7, { device: "tablet", turn: 3, readAt: at("10:00:00.000") });
        assert.equal(gaveWay.locator, "20");
        assert.ok(!("turn" in gaveWay));
        assert.ok(!JSON.stringify(gaveWay).includes("phone"));
        assert.equal((await turned(7, { device: "tablet", turn: 4 })).turn, 4);
      });

      it("isn't there when the write has no count, or half of one", async () => {
        const readAt = at("10:00:00.000");
        for (const sender of [{ readAt }, { readAt, device: "phone" }, { readAt, turn: 5 }]) {
          assert.ok(!("turn" in (await turned(7, sender))), JSON.stringify(sender));
        }
      });

      it("isn't there when the place has none", async () => {
        await turned(8, { readAt: at("12:00:00.000") });
        const gaveWay = await turned(7, { device: "phone", turn: 6, readAt: at("10:00:00.000") });
        assert.equal(gaveWay.locator, "8");
        assert.ok(!("turn" in gaveWay));
      });

      it("is nothing to a web app from before, which reads the answer as a book", async () => {
        const answer = await turned(21, { device: "phone", turn: 6 });
        const res = await t.app.inject({ method: "GET", url: `/library/${BOOK}`, headers: { cookie } });
        assert.ok(!("turn" in res.json<Place>()));
        assert.deepEqual(libraryBookSchema.parse(answer), res.json());
      });
    });

    it("is refused when its count is no whole number", async () => {
      const res = await t.app.inject({
        method: "PATCH",
        url: `/library/${BOOK}/progress`,
        headers: { cookie },
        payload: { progress: 0.5, locator: "50", device: "phone", turn: 1.5 },
      });
      assert.equal(res.statusCode, 400);
      assert.equal((await kept()).locator, null);
    });
  });
});
