import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

describe("profile scoping", () => {
  let t: TestApp;
  let owner: string;
  let stranger: string;
  const ids = { note: "", folder: "", latex: "" };

  before(async () => {
    t = await buildTestApp();
    owner = await t.signIn("subject-owner");
    stranger = await t.signIn("subject-stranger");

    const post = async (url: string, payload: object) => {
      const res = await t.app.inject({ method: "POST", url, headers: { cookie: owner }, payload });
      assert.equal(res.statusCode, 201, `${url}: ${res.body}`);
      return res.json().id as string;
    };
    ids.note = await post("/notes", { title: "Private" });
    ids.folder = await post("/note-folders", { name: "Private folder" });
    ids.latex = await post("/latex", { title: "Private paper" });
  });
  after(async () => {
    await t.close();
  });

  it("the owner can read their own note and project", async () => {
    for (const url of [`/notes/${ids.note}`, `/latex/${ids.latex}`]) {
      const res = await t.app.inject({ method: "GET", url, headers: { cookie: owner } });
      assert.equal(res.statusCode, 200, url);
    }
  });

  it("another subject's note is 404", async () => {
    const res = await t.app.inject({
      method: "GET",
      url: `/notes/${ids.note}`,
      headers: { cookie: stranger },
    });
    assert.equal(res.statusCode, 404);
  });

  it("another subject's folder is 404", async () => {
    const res = await t.app.inject({
      method: "PATCH",
      url: `/note-folders/${ids.folder}`,
      headers: { cookie: stranger },
      payload: { name: "Renamed" },
    });
    assert.equal(res.statusCode, 404);
  });

  it("another subject's LaTeX project is 404", async () => {
    const res = await t.app.inject({
      method: "GET",
      url: `/latex/${ids.latex}`,
      headers: { cookie: stranger },
    });
    assert.equal(res.statusCode, 404);
  });

  it("another subject can't write a reading place for this one's profile", async () => {
    await knex("books").insert({
      id: "shared-book",
      title: "A book",
      format: "pdf",
      size_bytes: 8,
      progress: 0,
      created_at: "2026-12-01T10:00:00.000Z",
      subjects: "[]",
      source: "upload",
      kind: "book",
    });
    const profiles = await t.app.inject({ method: "GET", url: "/profiles", headers: { cookie: owner } });
    const profileId = profiles.json<{ id: string }[]>()[0]?.id;
    const write = (cookie: string, locator: string) =>
      t.app.inject({
        method: "PATCH",
        url: "/library/shared-book/progress",
        headers: { cookie },
        payload: { progress: 0.5, locator, profileId },
      });

    assert.equal((await write(owner, "7")).statusCode, 200);
    assert.equal((await write(stranger, "3")).statusCode, 404);
    const placeOf = async (cookie: string) =>
      (await t.app.inject({ method: "GET", url: "/library/shared-book", headers: { cookie } })).json().locator;
    assert.equal(await placeOf(owner), "7");
    assert.equal(await placeOf(stranger), null);
  });
});
