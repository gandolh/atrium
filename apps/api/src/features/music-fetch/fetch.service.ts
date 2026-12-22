import { randomUUID } from "node:crypto";
import { lstat, mkdir, rename, rm, utimes } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { INBOX_DIR } from "../../config.js";
import { readFetchRequest } from "./request.js";
import { runYtDlp } from "./yt-dlp.service.js";

const INCOMING_DIR = join(INBOX_DIR, ".incoming");
const OLDER_THAN_THE_INBOX_WAITS_MS = 60_000;

export type FetchResult = { ok: true; file: string } | { ok: false; message: string };

let fetching = false;

export async function fetchMusic(input: string, stop?: AbortSignal): Promise<FetchResult> {
  const request = readFetchRequest(input);
  if (!request.ok) return request;
  if (fetching) return { ok: false, message: "Another fetch is running" };
  fetching = true;
  try {
    return await fetchIntoInbox(request.url, stop);
  } finally {
    fetching = false;
  }
}

async function fetchIntoInbox(url: string, stop?: AbortSignal): Promise<FetchResult> {
  const jobId = randomUUID();
  const folder = join(INCOMING_DIR, jobId);
  await mkdir(folder, { recursive: true });
  try {
    const run = await runYtDlp(url, folder, stop);
    if (!run.ok) return run;
    if (run.printed === undefined) return { ok: false, message: "YouTube has no song by that name" };
    if (dirname(run.printed) !== folder) throw new Error(`yt-dlp wrote ${run.printed}, outside its folder`);
    return { ok: true, file: await moveToInbox(run.printed, jobId) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function moveToInbox(file: string, jobId: string): Promise<string> {
  const modified = new Date(Date.now() - OLDER_THAN_THE_INBOX_WAITS_MS);
  await utimes(file, modified, modified);
  const name = basename(file).replace(/^[.\s]+/, "");
  const target = join(INBOX_DIR, (await exists(join(INBOX_DIR, name))) ? `${jobId}-${name}` : name);
  await rename(file, target);
  return target;
}

function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return false;
      throw err;
    },
  );
}
