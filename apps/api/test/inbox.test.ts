import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BYTES_PER_MB } from "@ebook-reader/shared";
import { INBOX_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { scanInbox } from "../src/features/library/index.js";
import { buildTestApp, type TestApp } from "./harness.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/inbox-tone.mp3", import.meta.url));

const entries = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const inInbox = (name: string) => join(INBOX_DIR, name);

function settle(path: string): void {
  const aMinuteAgo = new Date(Date.now() - 60_000);
  utimesSync(path, aMinuteAgo, aMinuteAgo);
}

function drop(name: string): void {
  copyFileSync(FIXTURE, inInbox(name));
  settle(inInbox(name));
}

const rows = () => knex("books").select("*");

describe("the inbox", () => {
  let t: TestApp;
  const scan = () => scanInbox(t.app.log);

  before(async () => {
    t = await buildTestApp();
    mkdirSync(INBOX_DIR, { recursive: true });
  });
  afterEach(async () => {
    await knex("books").delete();
    for (const dir of [INBOX_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR]) {
      for (const name of entries(dir)) rmSync(join(dir, name), { recursive: true, force: true });
    }
  });
  after(async () => {
    await t.close();
  });

  it("imports a settled MP3 once, with its tags and cover, and takes it out of the inbox", async () => {
    drop("some download.mp3");

    await scan();
    await scan();

    const [row, ...others] = await rows();
    assert.ok(row, "no row");
    assert.equal(others.length, 0);
    assert.equal(row.source, "inbox");
    assert.equal(row.title, "Inbox Tone");
    assert.equal(row.author, "Fixture Artist");
    assert.equal(row.kind, "audio");
    assert.deepEqual(entries(INBOX_DIR), []);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), [`${row.id}.mp3`]);
    assert.deepEqual(readFileSync(join(LIBRARY_FILES_DIR, `${row.id}.mp3`)), readFileSync(FIXTURE));
    assert.deepEqual(entries(THUMBNAILS_DIR), [`${row.id}.jpg`]);
  });

  it("leaves a dot file, a folder, a link and a file that just changed", async () => {
    drop(".partial.mp3");
    mkdirSync(inInbox("album.mp3"));
    copyFileSync(FIXTURE, inInbox("album.mp3/track.mp3"));
    settle(inInbox("album.mp3/track.mp3"));
    settle(inInbox("album.mp3"));
    symlinkSync(FIXTURE, inInbox("link.mp3"));
    copyFileSync(FIXTURE, inInbox("still-copying.mp3"));
    const aSecondAgo = new Date(Date.now() - 1000);
    utimesSync(inInbox("still-copying.mp3"), aSecondAgo, aSecondAgo);

    await scan();

    assert.equal((await rows()).length, 0);
    assert.deepEqual(entries(INBOX_DIR), [".partial.mp3", "album.mp3", "link.mp3", "still-copying.mp3"]);
    assert.deepEqual(entries(inInbox("album.mp3")), ["track.mp3"]);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
  });

  it("moves a format it refuses and a file over the cap to rejected/, overwriting nothing", async () => {
    const put = (name: string, body: string) => {
      writeFileSync(inInbox(name), body);
      settle(inInbox(name));
    };
    put("notes.txt", "first");
    writeFileSync(inInbox("huge.mp3"), "");
    truncateSync(inInbox("huge.mp3"), 50 * BYTES_PER_MB + 1);
    settle(inInbox("huge.mp3"));

    await scan();
    put("notes.txt", "second");
    await scan();

    assert.equal((await rows()).length, 0);
    assert.deepEqual(entries(INBOX_DIR), ["rejected"]);
    const rejected = entries(inInbox("rejected"));
    assert.equal(rejected.length, 3, rejected.join());
    assert.ok(rejected.includes("huge.mp3"));
    const notes = rejected.filter((name) => name.endsWith("notes.txt"));
    assert.deepEqual(notes.map((name) => readFileSync(inInbox(`rejected/${name}`), "utf8")).sort(), [
      "first",
      "second",
    ]);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
  });

  it("imports a file once when two passes start together", async () => {
    drop("twice.mp3");

    await Promise.all([scan(), scan()]);

    assert.equal((await rows()).length, 1);
    assert.equal(entries(LIBRARY_FILES_DIR).length, 1);
  });

  it("keeps the file and leaves nothing half imported when the insert fails, then imports it", async () => {
    drop("unlucky.mp3");
    await knex.raw("CREATE TRIGGER fail_book_insert BEFORE INSERT ON books BEGIN SELECT RAISE(ABORT, 'forced'); END");
    try {
      await scan();
    } finally {
      await knex.raw("DROP TRIGGER fail_book_insert");
    }

    assert.deepEqual(entries(INBOX_DIR), ["unlucky.mp3"]);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
    assert.deepEqual(entries(THUMBNAILS_DIR), []);

    await scan();
    assert.equal((await rows()).length, 1);
    assert.deepEqual(entries(INBOX_DIR), []);
  });

  it("takes an import back when the inbox won't give the file up", async () => {
    drop("stuck.mp3");
    chmodSync(INBOX_DIR, 0o500);
    try {
      await scan();
      await scan();
    } finally {
      chmodSync(INBOX_DIR, 0o700);
    }

    assert.equal((await rows()).length, 0);
    assert.deepEqual(entries(INBOX_DIR), ["stuck.mp3"]);
    assert.deepEqual(entries(LIBRARY_FILES_DIR), []);
    assert.deepEqual(entries(THUMBNAILS_DIR), []);
  });
});
