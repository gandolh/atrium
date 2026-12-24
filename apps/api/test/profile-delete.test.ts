import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { knex } from "../src/db/knex.js";
import { projectDirFor } from "../src/lib/paths.js";
import { buildTestApp, type TestApp } from "./harness.js";

describe("deleting a profile keeps what was written in it", () => {
  let t: TestApp;
  let cookie: string;
  let defaultId: string;
  let made = 0;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-keeper");
    const profiles = await t.app.inject({ method: "GET", url: "/profiles", headers: { cookie } });
    defaultId = profiles.json()[0].id;
  });
  after(async () => {
    await t.close();
  });

  const call = (method: "POST" | "DELETE", url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

  async function profileWith(notes: number, projects: number) {
    const created = await call("POST", "/profiles", { name: `Invented ${++made}`, color: "rose" });
    assert.equal(created.statusCode, 201, created.body);
    const id = created.json().id as string;
    assert.equal((await call("POST", `/profiles/${id}/activate`)).statusCode, 200);
    const noteIds: string[] = [];
    for (let i = 0; i < notes; i += 1) {
      noteIds.push((await call("POST", "/notes", { title: `Note ${i}` })).json().id);
    }
    const projectIds: string[] = [];
    for (let i = 0; i < projects; i += 1) {
      const res = await call("POST", "/latex", { title: `Project ${i}` });
      assert.equal(res.statusCode, 201, res.body);
      projectIds.push(res.json().id);
    }
    return { id, noteIds, projectIds };
  }

  const ownerOf = async (table: "notes" | "latex_projects", ids: string[]) =>
    (await knex(table).whereIn("id", ids).select("profile_id")).map((r: { profile_id: string }) => r.profile_id);
  const exists = async (id: string) => Boolean(await knex("profiles").where({ id }).first());
  const onDisk = (ids: string[]) => ids.map((id) => existsSync(join(projectDirFor(id), "main.tex")));

  it("goes at the first request when there is nothing to keep", async () => {
    const { id } = await profileWith(0, 0);
    const res = await call("DELETE", `/profiles/${id}`);
    assert.equal(res.statusCode, 204, res.body);
    assert.equal(await exists(id), false);
  });

  for (const [label, notes, projects] of [
    ["notes only", 2, 0],
    ["projects only", 0, 1],
    ["notes and projects", 3, 2],
  ] as const) {
    it(`asks first, then moves to the default profile: ${label}`, async () => {
      const { id, noteIds, projectIds } = await profileWith(notes, projects);

      const refused = await call("DELETE", `/profiles/${id}`);
      assert.equal(refused.statusCode, 409, refused.body);
      assert.deepEqual(refused.json(), { error: "PROFILE_HAS_NOTES", noteCount: notes, projectCount: projects });
      assert.equal(await exists(id), true);
      assert.deepEqual(await ownerOf("notes", noteIds), Array(notes).fill(id));
      assert.deepEqual(await ownerOf("latex_projects", projectIds), Array(projects).fill(id));

      const res = await call("DELETE", `/profiles/${id}?reassign=1`);
      assert.equal(res.statusCode, 204, res.body);
      assert.equal(await exists(id), false);
      assert.deepEqual(await ownerOf("notes", noteIds), Array(notes).fill(defaultId));
      assert.deepEqual(await ownerOf("latex_projects", projectIds), Array(projects).fill(defaultId));
      assert.deepEqual(onDisk(projectIds), Array(projects).fill(true));
    });
  }

  it("moves nothing when the delete itself fails", async () => {
    const { id, noteIds, projectIds } = await profileWith(1, 1);
    await knex.raw(
      `CREATE TRIGGER refuse_profile_delete BEFORE DELETE ON profiles BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    );
    try {
      const res = await call("DELETE", `/profiles/${id}?reassign=1`);
      assert.equal(res.statusCode, 500, res.body);
    } finally {
      await knex.raw("DROP TRIGGER refuse_profile_delete");
    }
    assert.deepEqual(await ownerOf("notes", noteIds), [id]);
    assert.deepEqual(await ownerOf("latex_projects", projectIds), [id]);
    assert.deepEqual(onDisk(projectIds), [true]);
  });
});
