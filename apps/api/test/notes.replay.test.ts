import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { buildTestApp, type TestApp } from "./harness.js";

// The first path came out of the model in .claude/skills/verify-notes: until 2026-12-22 the laptop's letter replaced
// the phone's text.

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
  const save = (text: string, madeFrom?: string, note = id) =>
    t.app.inject({
      method: "PATCH",
      url: `/notes/${note}`,
      headers: { cookie, ...(madeFrom === undefined ? {} : { "if-match": `"${madeFrom}"` }) },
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
    assert.equal(late.statusCode, 412, late.body);
    assert.deepEqual(late.json(), { error: "NOTE_CHANGED", note: await read() });
    assert.deepEqual(await texts(), ["milk, bread, lamp oil"]);
  });

  it("takes the laptop's text once the save names the version it was refused for", async () => {
    const refused = await save("milk!", "2026-01-01T00:00:00.000Z");
    const { note } = refused.json<{ note: { updatedAt: string } }>();
    assert.equal((await save("milk!", note.updatedAt)).statusCode, 200);
    assert.deepEqual(await texts(), ["milk!"]);
  });

  it("takes a save that names no version, as before", async () => {
    assert.equal((await save("tea")).statusCode, 200);
    assert.deepEqual(await texts(), ["tea"]);
  });

  it("takes one of two saves made from the same version at the same time", async () => {
    const { updatedAt } = await read();
    const answers = await Promise.all([save("from the phone", updatedAt), save("from the laptop", updatedAt)]);
    assert.deepEqual(answers.map((a) => a.statusCode).sort(), [200, 412]);
    const [stored] = answers.filter((a) => a.statusCode === 200);
    assert.deepEqual(stored?.json(), await read());
  });

  it("gives each save a later version, also within one millisecond and when the clock goes back", async () => {
    const at = Date.now() + 60_000;
    mock.timers.enable({ apis: ["Date"], now: at });
    try {
      const versions: string[] = [];
      for (const text of ["one", "two"]) versions.push((await save(text)).json<{ updatedAt: string }>().updatedAt);
      mock.timers.setTime(at - 60_000);
      versions.push((await save("three", versions[1])).json<{ updatedAt: string }>().updatedAt);
      assert.deepEqual(
        versions.map((v) => Date.parse(v) - at),
        [0, 1, 2],
      );
      assert.equal((await save("late", versions[0])).statusCode, 412);
    } finally {
      mock.timers.reset();
    }
  });

  it("answers 404 for a note that is gone, not 412", async () => {
    assert.equal((await save("milk", "2026-01-01T00:00:00.000Z", "no-such-note")).statusCode, 404);
  });
});
