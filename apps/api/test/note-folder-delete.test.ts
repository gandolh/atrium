import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

describe("deleting a note folder deletes everything inside it", () => {
  let t: TestApp;
  let cookie: string;
  let other: string;

  const call = async (as: string, method: "GET" | "POST" | "DELETE", url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie: as }, payload });
  const folder = async (as: string, name: string, parentId: string | null = null) =>
    (await call(as, "POST", "/note-folders", { name, parentId })).json().id as string;
  const note = async (as: string, title: string, folderId: string | null) => {
    const id = (await call(as, "POST", "/notes", { title })).json().id as string;
    if (folderId) await knex("notes").where({ id }).update({ folder_id: folderId });
    return id;
  };
  const noteIds = async () => {
    const rows: { id: string }[] = await knex("notes").select("id");
    return rows.map((n) => n.id);
  };
  const folderIds = async () => {
    const rows: { id: string }[] = await knex("note_folders").select("id");
    return rows.map((f) => f.id);
  };

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-deleter");
    other = await t.signIn("subject-bystander");
  });
  after(async () => {
    await t.close();
  });

  it("removes the folder, its subfolders and every note in them, and leaves nothing at the root", async () => {
    const top = await folder(cookie, "Top");
    const mid = await folder(cookie, "Mid", top);
    const leaf = await folder(cookie, "Leaf", mid);
    const sibling = await folder(cookie, "Sibling");
    const inTop = await note(cookie, "in top", top);
    const inLeaf = await note(cookie, "in leaf", leaf);
    const inSibling = await note(cookie, "in sibling", sibling);
    const atRoot = await note(cookie, "at root", null);

    const theirs = await folder(other, "Top");
    const theirsChild = await folder(other, "Mid", theirs);
    const theirNote = await note(other, "theirs", theirsChild);

    const res = await call(cookie, "DELETE", `/note-folders/${top}`);
    assert.equal(res.statusCode, 204);

    const notes = await noteIds();
    assert.ok(!notes.includes(inTop) && !notes.includes(inLeaf), "notes in the subtree are gone");
    for (const kept of [inSibling, atRoot, theirNote]) assert.ok(notes.includes(kept));
    const folders = await folderIds();
    for (const gone of [top, mid, leaf]) assert.ok(!folders.includes(gone));
    for (const kept of [sibling, theirs, theirsChild]) assert.ok(folders.includes(kept));
    const root: { id: string }[] = await knex("notes").whereNull("folder_id").select("id");
    assert.deepEqual(root.map((n) => n.id).sort(), [atRoot].sort());
    assert.equal((await knex("notes").where({ id: inSibling }).first()).folder_id, sibling);
  });

  it("deletes an empty folder with an empty subfolder", async () => {
    const parent = await folder(cookie, "Empty");
    const child = await folder(cookie, "Also empty", parent);
    assert.equal((await call(cookie, "DELETE", `/note-folders/${parent}`)).statusCode, 204);
    const folders = await folderIds();
    assert.ok(!folders.includes(parent) && !folders.includes(child));
  });

  it("answers 404 for a missing id and for another profile's folder, and touches nothing", async () => {
    const mine = await folder(cookie, "Mine");
    const mineNote = await note(cookie, "mine", mine);
    assert.equal((await call(cookie, "DELETE", "/note-folders/missing")).statusCode, 404);
    assert.equal((await call(other, "DELETE", `/note-folders/${mine}`)).statusCode, 404);
    assert.ok((await folderIds()).includes(mine));
    assert.ok((await noteIds()).includes(mineNote));
  });
});
