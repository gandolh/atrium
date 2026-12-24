import { createReadStream, type Stats } from "node:fs";
import { lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { detectFileType, isFileSizeValid } from "@ebook-reader/shared";
import { INBOX_DIR, MAX_UPLOAD_BYTES } from "../../config.js";
import { getBook } from "../../db/library-store.js";
import { present } from "../../lib/present.js";
import { deleteBookWithArtifacts, importBook } from "./service.js";

const SCAN_INTERVAL_MS = 60_000;
const SETTLE_MS = 30_000;
const REJECTED_DIR = "rejected";

let timer: NodeJS.Timeout | undefined;
let running: Promise<void> | undefined;
let stopping = false;

export function scanInbox(log: FastifyBaseLogger): Promise<void> {
  running ??= importWaitingFiles(log).finally(() => {
    running = undefined;
  });
  return running;
}

export function startInboxScan(log: FastifyBaseLogger): void {
  if (timer !== undefined) return;
  stopping = false;
  const tick = () => {
    scanInbox(log).catch((err) => log.error({ err }, "inbox pass failed"));
  };
  tick();
  timer = setInterval(tick, SCAN_INTERVAL_MS);
  timer.unref();
}

export async function stopInboxScan(): Promise<void> {
  stopping = true;
  clearInterval(timer);
  timer = undefined;
  await running?.catch(() => undefined);
}

async function importWaitingFiles(log: FastifyBaseLogger): Promise<void> {
  await mkdir(INBOX_DIR, { recursive: true });
  for (const entry of await readdir(INBOX_DIR, { withFileTypes: true })) {
    if (stopping) return;
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    try {
      await takeIn(entry.name, log);
    } catch (err) {
      log.warn({ err, file: entry.name }, "inbox import failed; the file stays for the next pass");
    }
  }
}

async function takeIn(name: string, log: FastifyBaseLogger): Promise<void> {
  const path = join(INBOX_DIR, name);
  const found = await lstat(path);
  if (!found.isFile() || Date.now() - found.mtimeMs < SETTLE_MS) return;

  const format = detectFileType(name);
  if (format === null) return reject(name, "not a format the library takes", log);
  if (found.size === 0) return reject(name, "empty file", log);
  if (!isFileSizeValid(found.size, MAX_UPLOAD_BYTES)) return reject(name, "over the upload size limit", log);

  const book = await importBook({
    open: () => createReadStream(path),
    isWhole: async () => isSameFile(found, await lstat(path)),
    filename: name,
    format,
    source: "inbox",
    log,
  });
  if (book === null || book === "EMPTY") return;

  try {
    await removeImported(path, found);
  } catch (err) {
    await deleteBookWithArtifacts(present(await getBook(book.id), "the row just imported"), log);
    throw err;
  }
  log.info({ file: name, id: book.id }, "imported from the inbox");
}

async function removeImported(path: string, imported: Stats): Promise<void> {
  const now = await lstat(path).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return undefined;
    throw err;
  });
  if (now !== undefined && isSameFile(imported, now)) await rm(path, { force: true });
}

function isSameFile(before: Stats, now: Stats): boolean {
  return before.ino === now.ino && before.size === now.size && before.mtimeMs === now.mtimeMs;
}

async function reject(name: string, reason: string, log: FastifyBaseLogger): Promise<void> {
  const dir = join(INBOX_DIR, REJECTED_DIR);
  await mkdir(dir, { recursive: true });
  if (!(await lstat(dir)).isDirectory()) throw new Error(`${dir} is not a folder`);
  const taken = await lstat(join(dir, name)).then(
    () => true,
    () => false,
  );
  await rename(join(INBOX_DIR, name), join(dir, taken ? `${Date.now()}-${name}` : name));
  log.warn({ file: name, reason }, "inbox file moved to rejected/");
}
