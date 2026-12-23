import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTestApp, type TestApp } from "./harness.js";

const NO_TEXT = { error: "FILE_CHANGED", message: "This file was deleted or renamed somewhere else.", file: null };

describe("saving a LaTeX file", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-saver");
  });
  after(async () => {
    await t.close();
  });

  const newProject = async (): Promise<string> => {
    const res = await t.app.inject({ method: "POST", url: "/latex", headers: { cookie }, payload: { title: "Paper" } });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  };
  const read = async (id: string, path = "main.tex") => {
    const res = await t.app.inject({ method: "GET", url: `/latex/${id}/files/${path}`, headers: { cookie } });
    return { status: res.statusCode, text: res.body, version: res.headers["x-file-version"], etag: res.headers.etag };
  };
  const save = async (id: string, text: string, from: Record<string, string> = {}, path = "main.tex") => {
    const res = await t.app.inject({
      method: "PUT",
      url: `/latex/${id}/files/${path}`,
      headers: { cookie, "content-type": "text/plain; charset=utf-8", ...from },
      payload: text,
    });
    return { status: res.statusCode, body: res.json(), version: res.headers["x-file-version"] as string };
  };
  const paths = async (id: string): Promise<string[]> => {
    const res = await t.app.inject({ method: "GET", url: `/latex/${id}/files`, headers: { cookie } });
    return res.json<{ path: string }[]>().map((f) => f.path);
  };

  it("refuses the second of two saves made from one text, and keeps the first", async () => {
    const id = await newProject();
    const opened = (await read(id)).version as string;

    const first = await save(id, "from the phone", { "if-match": opened });
    assert.equal(first.status, 200);
    const second = await save(id, "from the laptop", { "if-match": opened });
    assert.equal(second.status, 412);
    assert.deepEqual(second.body, {
      error: "FILE_CHANGED",
      message: "This file was changed somewhere else.",
      file: { version: first.version, text: "from the phone" },
    });
    assert.equal((await read(id)).text, "from the phone");
  });

  it("answers a read and a save with the version the next save names", async () => {
    const id = await newProject();
    const opened = await read(id);
    assert.equal(opened.version, opened.etag);

    const first = await save(id, "one", { "if-match": opened.version as string });
    assert.equal((await read(id)).version, first.version);
    const second = await save(id, "one, two", { "if-match": first.version });
    assert.equal(second.status, 200);
    assert.equal((await read(id)).text, "one, two");
  });

  it("takes a save that names no version", async () => {
    const id = await newProject();
    await save(id, "first");
    assert.equal((await save(id, "second")).status, 200);
    assert.equal((await read(id)).text, "second");
  });

  it("gives every save its own version, also for texts of one length in one tick of the clock", async () => {
    const id = await newProject();
    const versions = new Set<string>();
    for (let i = 0; i < 40; i++) versions.add((await save(id, `text ${i % 10}`)).version);
    assert.equal(versions.size, 40);
  });

  it("lets one of two saves at the same moment through", async () => {
    const id = await newProject();
    for (let round = 0; round < 20; round++) {
      const from = { "if-match": (await read(id)).version as string };
      const texts = [`phone ${round}`, `laptop ${round}`];
      const answers = await Promise.all(texts.map((text) => save(id, text, from)));
      assert.deepEqual(answers.map((a) => a.status).sort(), [200, 412]);

      const winner = answers.findIndex((a) => a.status === 200);
      const stored = await read(id);
      assert.equal(stored.text, texts[winner]);
      assert.equal(stored.version, answers[winner]?.version);
      assert.deepEqual(answers[1 - winner]?.body.file, { version: stored.version, text: stored.text });
    }
  });

  it("shows a compile and a reader whole files only, while saves go on", async () => {
    const id = await newProject();
    const texts = ["phone", "laptop"].map((word) => `% ${word}\n`.repeat(400_000));
    const documents = ["phone", "laptop"].map(
      (word) => `\\documentclass{article}\n\\begin{document}\n${word}\n\\end{document}\n`,
    );
    await save(id, texts[0] as string, {}, "data.txt");

    let isSaving = true;
    const seen = new Set<string>();
    const reader = (async () => {
      while (isSaving) {
        const { status, text } = await read(id, "data.txt");
        seen.add(status === 200 && texts.includes(text) ? "whole" : `${status}, ${text.length} characters`);
        seen.add((await paths(id)).join());
      }
    })();
    const compile = t.app.inject({ method: "POST", url: `/latex/${id}/compile`, headers: { cookie } });
    const saved = new Set<number>();
    for (let i = 1; i <= 12; i++) {
      saved.add((await save(id, texts[i % 2] as string, {}, "data.txt")).status);
      saved.add((await save(id, documents[i % 2] as string)).status);
    }
    isSaving = false;
    await reader;

    assert.deepEqual(saved, new Set([200]));
    assert.deepEqual([...seen].sort(), ["data.txt,main.tex", "whole"]);
    const compiled = (await compile).json<{ status: string; diagnostics: unknown[] }>();
    assert.deepEqual([compiled.status, compiled.diagnostics], ["ready", []]);
  });

  it("doesn't bring a deleted or renamed file back for a save that was made from it", async () => {
    const id = await newProject();
    const made = await save(id, "a chapter", { "if-none-match": "*" }, "chapter.tex");
    assert.equal(made.status, 201);
    const renamed = await t.app.inject({
      method: "POST",
      url: `/latex/${id}/rename`,
      headers: { cookie },
      payload: { from: "chapter.tex", to: "intro.tex" },
    });
    assert.equal(renamed.statusCode, 200, renamed.body);

    const late = await save(id, "a chapter, and a line", { "if-match": made.version }, "chapter.tex");
    assert.equal(late.status, 412);
    assert.deepEqual(late.body, NO_TEXT);
    assert.deepEqual(await paths(id), ["intro.tex", "main.tex"]);

    const moved = await save(id, "an introduction", { "if-match": made.version }, "intro.tex");
    assert.equal(moved.status, 200, "a renamed file keeps its version");
  });

  it("doesn't empty a file that another tab made under the same name", async () => {
    const id = await newProject();
    const answers = await Promise.all(
      ["phone", "laptop"].map((text) => save(id, text, { "if-none-match": "*" }, "notes.tex")),
    );
    assert.deepEqual(answers.map((a) => a.status).sort(), [201, 412]);

    const { text, version } = await read(id, "notes.tex");
    assert.deepEqual((await save(id, "", { "if-none-match": "*" }, "notes.tex")).body, {
      error: "FILE_CHANGED",
      message: "A file already exists at that path.",
      file: { version, text },
    });
    assert.equal((await read(id, "notes.tex")).text, text);
  });
});
