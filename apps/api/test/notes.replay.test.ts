import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTestApp, type TestApp } from "./harness.js";

// The path came out of the model in .claude/skills/verify-notes. The plain test does its steps, and the rule it
// breaks is a test that is expected to fail: once that one passes, the bug is gone.

describe("one note, open on two devices", () => {
  let t: TestApp;
  let cookie: string;
  let id: string;

  const page = (text: string) => ({
    template: "blank",
    strokes: [],
    texts: [{ id: "list", x: 0.1, y: 0.1, w: 0.5, size: 0.03, text }],
  });
  const read = async () => {
    const res = await t.app.inject({ method: "GET", url: `/notes/${id}`, headers: { cookie } });
    assert.equal(res.statusCode, 200, res.body);
    return res.json<{ updatedAt: string; pages: { texts: { text: string }[] }[] }>();
  };
  const save = (text: string, madeFrom: string) =>
    t.app.inject({
      method: "PATCH",
      url: `/notes/${id}`,
      headers: { cookie, "if-match": `"${madeFrom}"` },
      payload: { title: "Shopping", pages: [page(text)] },
    });
  const texts = async () => (await read()).pages.flatMap((p) => p.texts.map((box) => box.text));

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-writer");
    const res = await t.app.inject({
      method: "POST",
      url: "/notes",
      headers: { cookie },
      payload: { title: "Shopping" },
    });
    assert.equal(res.statusCode, 201, res.body);
    id = res.json<{ id: string }>().id;
  });
  after(async () => {
    await t.close();
  });

  it("the phone saves a longer text, then the laptop saves one letter from the version it still shows", async () => {
    assert.equal((await save("milk", (await read()).updatedAt)).statusCode, 200);
    const [phone, laptop] = [await read(), await read()];

    assert.equal((await save("milk, bread, lamp oil", phone.updatedAt)).statusCode, 200);
    assert.deepEqual(await texts(), ["milk, bread, lamp oil"]);
    const late = await save("milk!", laptop.updatedAt);
    assert.ok([200, 412].includes(late.statusCode), late.body);
  });

  it("the phone's text is still there", { expectFailure: true }, async () => {
    assert.deepEqual(await texts(), ["milk, bread, lamp oil"]);
  });
});
