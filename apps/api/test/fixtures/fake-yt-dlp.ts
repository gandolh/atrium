#!/usr/bin/env node
import { spawn } from "node:child_process";
import { copyFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("./inbox-tone.mp3", import.meta.url));

const args = process.argv.slice(2);
const url = new URL(args.at(-1) ?? "");
const song = url.searchParams.get("q") ?? url.href;
const folder = dirname(args[args.indexOf("-o") + 1] ?? "");

function write(name: string): void {
  const file = join(folder, name);
  copyFileSync(FIXTURE, file);
  process.stdout.write(`${file}\n`);
}

/** The file's name as yt-dlp makes it from `-o`, where `.NB` cuts a field to N bytes of whole characters. */
function fromTemplate(fields: Record<string, string>): string {
  const template = basename(args[args.indexOf("-o") + 1] ?? "");
  return template.replace(/%\(([^)]*)\)(?:\.(\d+)B|s)/g, (_, field: string, bytes?: string) => {
    const value = fields[field] ?? "NA";
    if (bytes === undefined) return value;
    return Buffer.from(value)
      .subarray(0, Number(bytes))
      .toString("utf8")
      .replace(/\uFFFD+$/, "");
  });
}

function record(facts: object): void {
  const file = join(dirname(folder), "fake-yt-dlp.json");
  writeFileSync(`${file}.part`, JSON.stringify({ args, env: process.env, ...facts }));
  renameSync(`${file}.part`, file);
}

switch (song) {
  case "outdated":
    record({});
    process.stderr.write("WARNING: [youtube] abc: nsig extraction failed: Some formats may be missing\n");
    process.stderr.write(
      "ERROR: [youtube] abc: Unable to extract player response; please report this issue on  https://github.com/yt-dlp/yt-dlp/issues?q= , filling out the appropriate issue template. Confirm you are on the latest version using  yt-dlp -U\n",
    );
    process.exitCode = 1;
    break;
  case "search refused":
    record({});
    process.stderr.write(
      'ERROR: query "search refused" page 1: Unable to download API page: HTTP Error 400: Bad Request (caused by <HTTPError 400: Bad Request>)\n',
    );
    process.exitCode = 1;
    break;
  case "offline":
    record({});
    process.stderr.write(
      "ERROR: query \"offline\" page 1: Unable to download API page: [Errno -3] Temporary failure in name resolution (caused by TransportError('[Errno -3] Temporary failure in name resolution'))\n",
    );
    process.exitCode = 1;
    break;
  case "no ffmpeg":
    record({});
    process.stderr.write("ERROR: Postprocessing: ffprobe and ffmpeg not found\n");
    process.exitCode = 1;
    break;
  case "unknown":
    record({});
    break;
  case "endless": {
    const converter = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });
    writeFileSync(join(folder, "half.webm.part"), "");
    setInterval(() => {}, 1000);
    record({ pids: [process.pid, converter.pid] });
    break;
  }
  case "a very long title": {
    write(fromTemplate({ "artists.0,uploader": "歌".repeat(60), "track,title": "长".repeat(120), ext: "mp3" }));
    record({});
    break;
  }
  case "38 special":
    write(".38 Special - Hold On Loosely.mp3");
    record({});
    break;
  default:
    write("Fixture Artist - Fără Tine.mp3");
    record({});
}
