import { spawn } from "node:child_process";
import { join } from "node:path";
import { YTDLP_PATH, ytDlpEnv } from "../../config.js";

export const TIMEOUT_MS = 10 * 60_000;
const OUTPUT_KEPT = 8_192;

// yt-dlp turns these into look-alikes of three bytes, but only after the template has cut the name to its length.
const REPLACED_BY_LONGER_ONES = String.raw`["*:<>?|/\\]`;

export type YtDlpResult = { ok: true; printed: string | undefined } | { ok: false; message: string };

export function runYtDlp(url: string, folder: string, stop?: AbortSignal): Promise<YtDlpResult> {
  return new Promise((resolve) => {
    const child = spawn(YTDLP_PATH, fetchArgs(url, folder), {
      stdio: ["ignore", "pipe", "pipe"],
      env: ytDlpEnv(),
      detached: true,
    });

    let killedBecause: string | undefined;
    const kill = (reason: string): void => {
      killedBecause ??= reason;
      if (child.pid !== undefined) killGroup(child.pid);
    };
    const onStop = (): void => kill("The fetch was stopped");
    const timer = setTimeout(() => kill("The fetch took more than 10 minutes and was stopped"), TIMEOUT_MS);
    const finish = (result: YtDlpResult): void => {
      clearTimeout(timer);
      stop?.removeEventListener("abort", onStop);
      resolve(result);
    };

    let output = "";
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      output = (output + text).slice(-OUTPUT_KEPT);
    });
    let errors = "";
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      errors = (errors + text).slice(-OUTPUT_KEPT);
    });

    child.on("error", (err) => finish({ ok: false, message: `yt-dlp did not start: ${err.message}` }));
    child.on("close", (code) => {
      if (killedBecause !== undefined) finish({ ok: false, message: killedBecause });
      else if (code !== 0) finish({ ok: false, message: failureMessage(errors, code) });
      else finish({ ok: true, printed: lines(output).at(-1) });
    });

    stop?.addEventListener("abort", onStop);
    if (stop?.aborted) onStop();
  });
}

function fetchArgs(url: string, folder: string): string[] {
  return [
    "--js-runtimes",
    "node",
    "--no-playlist",
    "--playlist-items",
    "1",
    "-f",
    "bestaudio",
    "-x",
    "--audio-format",
    "mp3",
    "--audio-quality",
    "2",
    "--parse-metadata",
    "%(artists.0|)s:(?P<meta_artist>.+)",
    "--parse-metadata",
    "%(artists.0,uploader)s:file_artist",
    "--parse-metadata",
    "%(track,title)s:file_title",
    "--replace-in-metadata",
    "file_artist,file_title",
    REPLACED_BY_LONGER_ONES,
    "_",
    "--embed-metadata",
    "--embed-thumbnail",
    "--convert-thumbnails",
    "jpg",
    "--no-progress",
    "--print",
    "after_move:filepath",
    "-o",
    join(folder, "%(file_artist).50B - %(file_title).147B.%(ext)s"),
    "--",
    url,
  ];
}

function killGroup(leader: number): void {
  try {
    process.kill(-leader, "SIGKILL");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw err;
  }
}

function failureMessage(errors: string, code: number | null): string {
  const said = lines(errors);
  const error = said.filter((line) => line.startsWith("ERROR:")).at(-1) ?? said.at(-1) ?? `exit code ${code}`;
  const reason = error.replace(/^ERROR: /, "").replace(/; please report this issue on.*$/, "");
  const youTubeAnswered = !error.includes("TransportError(");
  const youTubeChanged = /^ERROR: (\[|query ")/.test(error) || error.includes("HTTP Error 403");
  return `yt-dlp failed: ${reason}${youTubeAnswered && youTubeChanged ? ". yt-dlp may need an update" : ""}`;
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line.trim() !== "");
}
