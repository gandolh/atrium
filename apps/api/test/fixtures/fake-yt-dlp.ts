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

type Fields = Record<string, string | undefined>;

/** The first field there is of a list like `track,title`, and yt-dlp's "NA" where there is none. */
function valueOf(fields: Fields, names: string): string {
  const name = names.split(",").find((one) => fields[one] !== undefined);
  return (name === undefined ? undefined : fields[name]) ?? "NA";
}

/** `--parse-metadata "%(a,b)s:c"` and `--replace-in-metadata "c,d" regex text`, in the order they are given. */
function withMetadataOptions(fields: Fields): Fields {
  const changed = { ...fields };
  for (const [at, arg] of args.entries()) {
    const [first = "", regex = "", text = ""] = args.slice(at + 1);
    const copied = arg === "--parse-metadata" ? /^%\(([^)]*)\)s:(\w+)$/.exec(first) : null;
    if (copied) changed[copied[2]!] = valueOf(changed, copied[1]!);
    if (arg !== "--replace-in-metadata") continue;
    for (const name of first.split(",")) changed[name] = changed[name]?.replace(new RegExp(regex, "g"), text);
  }
  return changed;
}

function lookAlike(character: string): string {
  if (character === "/") return "\u29F8";
  if (character === "\\") return "\u29F9";
  return String.fromCharCode(character.charCodeAt(0) + 0xfee0);
}

/**
 * The file's name as yt-dlp makes it from `-o`. `.NB` cuts a field to N bytes of whole characters first. Only then are
 * the characters that some disks refuse turned into look-alikes, which take three bytes each.
 */
function fromTemplate(song: Fields): string {
  const fields = withMetadataOptions(song);
  const template = basename(args[args.indexOf("-o") + 1] ?? "");
  return template.replace(/%\(([^)]*)\)(?:\.(\d+)B|s)/g, (_, names: string, bytes?: string) => {
    const value = valueOf(fields, names);
    const cut =
      bytes === undefined
        ? value
        : Buffer.from(value)
            .subarray(0, Number(bytes))
            .toString("utf8")
            .replace(/\uFFFD+$/, "");
    return cut.replace(/["*:<>?|/\\]/g, lookAlike);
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
    write(fromTemplate({ "artists.0": "歌".repeat(60), title: "长".repeat(120), ext: "mp3" }));
    record({});
    break;
  }
  case "a title full of signs":
    write(fromTemplate({ uploader: "AC/DC", title: '"*:<>?|/\\'.repeat(17), ext: "mp3" }));
    record({});
    break;
  case "38 special":
    write(".38 Special - Hold On Loosely.mp3");
    record({});
    break;
  default:
    write("Fixture Artist - Fără Tine.mp3");
    record({});
}
