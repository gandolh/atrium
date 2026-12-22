import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildTestApp, type TestApp } from "./harness.js";

describe("a write from another origin", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-writer");
  });
  after(async () => {
    await t.close();
  });

  const createProfile = (name: string, headers: Record<string, string>) =>
    t.app.inject({
      method: "POST",
      url: "/profiles",
      headers: { cookie, ...headers },
      payload: { name, color: "sky" },
    });

  const profileNames = async () => {
    const res = await t.app.inject({ method: "GET", url: "/profiles", headers: { cookie } });
    return res.json().map((p: { name: string }) => p.name);
  };

  it("is refused with 403 and writes nothing", async () => {
    const res = await createProfile("Elsewhere", { origin: "https://example.net" });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.json(), {
      statusCode: 403,
      error: "Forbidden",
      message: "Atrium only accepts changes from its own pages.",
    });
    assert.ok(!(await profileNames()).includes("Elsewhere"));
  });

  it("passes from the app's own origin", async () => {
    const res = await createProfile("Own page", { origin: "http://localhost:5173" });
    assert.equal(res.statusCode, 201, res.body);
  });

  it("passes with neither Origin nor Sec-Fetch-Site, as the bot and scripts send", async () => {
    const res = await createProfile("Script", {});
    assert.equal(res.statusCode, 201, res.body);
  });
});
