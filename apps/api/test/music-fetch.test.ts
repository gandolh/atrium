import { after, afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  lutimesSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setInterval as every } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { DATA_DIR, INBOX_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { scanInbox } from "../src/features/library/index.js";
import { fetchMusic, sweepAbandonedFetches } from "../src/features/music-fetch/index.js";
import { buildTestApp } from "./harness.js";

const INCOMING = join(INBOX_DIR, ".incoming");
const RECORD = join(INCOMING, "fake-yt-dlp.json");
const SONG = "Fixture Artist - Fără Tine.mp3";
const MINUTE = 60_000;
const NEVER_HANG = { timeout: MINUTE / 2 };

interface FakeRun {
  args: string[];
  env: NodeJS.ProcessEnv;
  pids?: number[];
}

const lastRun = () => JSON.parse(readFileSync(RECORD, "utf8")) as FakeRun;
const jobFolders = () => readdirSync(INCOMING).filter((name) => join(INCOMING, name) !== RECORD);
const songs = () => readdirSync(INBOX_DIR).filter((name) => name !== ".incoming");

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(holds: () => boolean, what: string): Promise<void> {
  let checks = 0;
  for await (const _ of every(20)) {
    if (holds()) return;
    checks += 1;
    assert.ok(checks < 500, `waited 10 s for ${what}`);
  }
}

async function assertAllStopped(run: FakeRun): Promise<void> {
  assert.equal(run.pids?.length, 2);
  await until(() => !run.pids?.some(isRunning), "yt-dlp and what it started to end");
  assert.deepEqual(jobFolders(), []);
  assert.deepEqual(songs(), []);
}

before(() => {
  mkdirSync(INBOX_DIR, { recursive: true });
});
afterEach(() => {
  mock.timers.reset();
  const left = existsSync(RECORD) ? (lastRun().pids ?? []).filter(isRunning) : [];
  for (const pid of left) process.kill(pid, "SIGKILL");
  for (const name of readdirSync(INBOX_DIR)) rmSync(join(INBOX_DIR, name), { recursive: true, force: true });
});

describe("what a fetch asks YouTube for", () => {
  const accepted = [
    ["https://www.youtube.com/watch?v=abc&list=xyz", "https://www.youtube.com/watch?v=abc&list=xyz"],
    ["http://youtube.com/watch?v=abc", "http://youtube.com/watch?v=abc"],
    ["https://m.youtube.com/watch?v=abc", "https://m.youtube.com/watch?v=abc"],
    ["https://music.youtube.com/watch?v=abc", "https://music.youtube.com/watch?v=abc"],
    ["  https://youtu.be/abc  ", "https://youtu.be/abc"],
    ["Perfect fără tine", "https://music.youtube.com/search?q=Perfect+f%C4%83r%C4%83+tine#songs"],
    ["--exec reboot", "https://music.youtube.com/search?q=--exec+reboot#songs"],
    ["Metallica: One", "https://music.youtube.com/search?q=Metallica%3A+One#songs"],
    ["$(reboot) & more #1", "https://music.youtube.com/search?q=%24%28reboot%29+%26+more+%231#songs"],
  ] as const;
  for (const [input, url] of accepted) {
    it(`takes ${JSON.stringify(input)}`, async () => {
      assert.ok((await fetchMusic(input)).ok);
      assert.deepEqual(lastRun().args.slice(-2), ["--", url]);
    });
  }

  const refused = [
    ["https://open.spotify.com/track/abc", /^Spotify links wait for spotify-dl$/],
    ["spotify:track:abc", /^Spotify links wait for spotify-dl$/],
    ["https://soundcloud.com/someone/song", /not soundcloud\.com$/],
    ["https://youtube.com.example.org/watch?v=abc", /not youtube\.com\.example\.org$/],
    ["https://www.youtube.com@example.org/watch?v=abc", /not example\.org$/],
    ["https://www.youtube.com:8443/watch?v=abc", /not www\.youtube\.com:8443$/],
    ["ftp://www.youtube.com/watch?v=abc", /not a web link$/],
    ["file:///etc/passwd", /not a web link$/],
    ["https://", /not a web link$/],
    ["  ", /^Give a song's name or a YouTube link$/],
  ] as const;
  for (const [input, message] of refused) {
    it(`refuses ${JSON.stringify(input)} without running yt-dlp`, async () => {
      const result = await fetchMusic(input);
      assert.ok(!result.ok);
      assert.match(result.message, message);
      assert.equal(existsSync(INCOMING), false);
    });
  }
});

describe("a fetch", () => {
  it("leaves the MP3 in the inbox, where one pass imports it", async () => {
    const t = await buildTestApp();
    after(() => t.close());

    assert.deepEqual(await fetchMusic("a song"), { ok: true, file: join(INBOX_DIR, SONG) });
    assert.deepEqual(songs(), [SONG]);
    assert.deepEqual(jobFolders(), []);

    await scanInbox(t.app.log);
    const imported = await knex("books").select("title", "author", "source");
    assert.deepEqual(imported, [{ title: "Inbox Tone", author: "Fixture Artist", source: "inbox" }]);
    assert.deepEqual(songs(), []);
  });

  it("fetches a title and an artist longer than a file name may be", async () => {
    const result = await fetchMusic("a very long title");
    assert.ok(result.ok, JSON.stringify(result));
    // 16 and 49 characters of 3 bytes: 48 and 147 bytes, which leaves room for a job id in front.
    assert.deepEqual(songs(), [`${"歌".repeat(16)} - ${"长".repeat(49)}.mp3`]);
    writeFileSync(join(INBOX_DIR, songs()[0]!), "another recording");
    assert.ok((await fetchMusic("a very long title")).ok);
    assert.equal(songs().length, 2);
  });

  it("fetches a title full of characters that yt-dlp replaces by longer ones", async () => {
    const result = await fetchMusic("a title full of signs");
    assert.ok(result.ok, JSON.stringify(result));
    assert.deepEqual(songs(), [`AC_DC - ${"_".repeat(147)}.mp3`]);
  });

  it("drops the dot a name starts with, which the inbox would skip", async () => {
    assert.ok((await fetchMusic("38 special")).ok);
    assert.deepEqual(songs(), ["38 Special - Hold On Loosely.mp3"]);
  });

  it("keeps a file of the same name that is already waiting", async () => {
    writeFileSync(join(INBOX_DIR, SONG), "another recording");
    const result = await fetchMusic("a song");
    assert.ok(result.ok);
    assert.equal(readFileSync(join(INBOX_DIR, SONG), "utf8"), "another recording");
    assert.equal(songs().length, 2);
    assert.ok(existsSync(result.file));
  });

  it("says yt-dlp may need an update when YouTube's page no longer reads", async () => {
    assert.deepEqual(await fetchMusic("outdated"), {
      ok: false,
      message: "yt-dlp failed: [youtube] abc: Unable to extract player response. yt-dlp may need an update",
    });
    assert.deepEqual(jobFolders(), []);
    assert.deepEqual(songs(), []);
  });

  it("says the same when YouTube refuses the search", async () => {
    const result = await fetchMusic("search refused");
    assert.ok(!result.ok);
    assert.match(result.message, /HTTP Error 400.*\. yt-dlp may need an update$/);
  });

  it("gives yt-dlp's own reason, and no update, for a failure on this side", async () => {
    assert.deepEqual(await fetchMusic("no ffmpeg"), {
      ok: false,
      message: "yt-dlp failed: Postprocessing: ffprobe and ffmpeg not found",
    });
    assert.deepEqual(jobFolders(), []);

    const offline = await fetchMusic("offline");
    assert.ok(!offline.ok);
    assert.match(offline.message, /Temporary failure in name resolution/);
    assert.doesNotMatch(offline.message, /update/);
  });

  it("says so when the search finds nothing", async () => {
    assert.deepEqual(await fetchMusic("unknown"), { ok: false, message: "YouTube has no song by that name" });
    assert.deepEqual(jobFolders(), []);
  });

  it("keeps the server's secrets from yt-dlp", async () => {
    process.env.WARD_OIDC_CLIENT_KEY = "the server's alone";
    after(() => {
      delete process.env.WARD_OIDC_CLIENT_KEY;
    });
    await fetchMusic("a song");
    const { env } = lastRun();
    assert.equal(env.PATH, process.env.PATH);
    assert.equal(env.WARD_OIDC_CLIENT_KEY, undefined);
  });

  it("ends yt-dlp and what it started after 10 minutes", NEVER_HANG, async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const fetch = fetchMusic("endless");
    await until(() => existsSync(RECORD), "the fake yt-dlp to start");
    const run = lastRun();

    mock.timers.tick(10 * MINUTE - 1);
    for await (const _ of every(200)) break;
    assert.ok(run.pids?.every(isRunning));
    mock.timers.tick(1);

    const result = await fetch;
    assert.ok(!result.ok);
    assert.match(result.message, /10 minutes/);
    await assertAllStopped(run);
  });

  it("refuses a second one while it runs, and takes the next one after it", NEVER_HANG, async () => {
    const stop = new AbortController();
    const first = fetchMusic("endless", stop.signal);
    await until(() => existsSync(RECORD), "the fake yt-dlp to start");

    assert.deepEqual(await fetchMusic("a song"), { ok: false, message: "Another fetch is running" });
    assert.deepEqual(songs(), []);

    stop.abort();
    assert.deepEqual(await first, { ok: false, message: "The fetch was stopped" });
    assert.ok((await fetchMusic("a song")).ok);
  });
});

describe("the music:fetch command", () => {
  const API = fileURLToPath(new URL("..", import.meta.url));
  const command = ["--import", "tsx", "src/scripts/fetch-music.ts"];
  const run = (args: string[], env: NodeJS.ProcessEnv = {}) =>
    new Promise<{ code: unknown; stdout: string; stderr: string }>((resolve) => {
      const options = { cwd: API, env: { ...process.env, ...env } };
      execFile(process.execPath, [...command, ...args], options, (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, stdout, stderr }),
      );
    });

  it("prints the file it wrote", async () => {
    const file = join(INBOX_DIR, SONG);
    assert.deepEqual(await run(["a song"]), { code: 0, stdout: `${file}\n`, stderr: "" });
    assert.ok(existsSync(file));
  });

  it("fails with the reason when yt-dlp isn't there, and when a name isn't one argument", async () => {
    const missing = await run(["a song"], { YTDLP_PATH: join(INBOX_DIR, "no-yt-dlp") });
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /^yt-dlp did not start: .*ENOENT/);
    assert.deepEqual(jobFolders(), []);

    const unquoted = await run(["a", "song"]);
    assert.equal(unquoted.code, 1);
    assert.match(unquoted.stderr, /in quotes/);
    assert.deepEqual(songs(), []);
  });

  it("stops yt-dlp and cleans up when it is told to stop", NEVER_HANG, async () => {
    const child = spawn(process.execPath, [...command, "endless"], { cwd: API, env: process.env, stdio: "ignore" });
    await until(() => existsSync(RECORD), "the fake yt-dlp to start");
    const started = lastRun();

    child.kill("SIGTERM");
    const [code] = (await once(child, "exit")) as [number | null];
    assert.equal(code, 1);
    await assertAllStopped(started);
  });
});

describe("the folders a killed fetch left", () => {
  it("go when they are older than a fetch may take, and nothing else does", async () => {
    const outside = join(DATA_DIR, "outside-the-inbox");
    const [old, recent, linked] = ["a", "b", "c"].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`);
    const hourAgo = new Date(Date.now() - 60 * MINUTE);
    mkdirSync(outside, { recursive: true });
    after(() => rmSync(outside, { recursive: true, force: true }));
    writeFileSync(join(outside, "keep.mp3"), "keep");
    utimesSync(outside, hourAgo, hourAgo);
    mkdirSync(join(INCOMING, old!), { recursive: true });
    writeFileSync(join(INCOMING, old!, "half.webm.part"), "");
    symlinkSync(outside, join(INCOMING, old!, "way-out"));
    mkdirSync(join(INCOMING, recent!));
    symlinkSync(outside, join(INCOMING, linked!));
    lutimesSync(join(INCOMING, linked!), hourAgo, hourAgo);
    mkdirSync(join(INCOMING, "not-a-job"));
    for (const name of [old!, "not-a-job"]) utimesSync(join(INCOMING, name), hourAgo, hourAgo);

    await sweepAbandonedFetches();

    assert.deepEqual(readdirSync(INCOMING).sort(), [recent, linked, "not-a-job"]);
    assert.equal(readFileSync(join(outside, "keep.mp3"), "utf8"), "keep");
  });

  it("are no trouble on a server that never fetched", async () => {
    assert.equal(await sweepAbandonedFetches(), 0);
    assert.equal(existsSync(INCOMING), false);
  });
});
