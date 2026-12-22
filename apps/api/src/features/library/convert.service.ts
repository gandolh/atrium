import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import AdmZip from "adm-zip";
import { convertTargetForFormat, type ConvertStatus, type FileType } from "@ebook-reader/shared";
import { startEbookConvert, type RunningConvert } from "./calibre.service.js";
import { CONVERT_JOB_TIMEOUT_MS, LIBRARY_FILES_DIR } from "../../config.js";
import { filePathFor } from "../../lib/paths.js";
import {
  getConvertedBook,
  getRunningConvert,
  insertConvertedBook,
  claimConvertSlot,
  resetConvert,
  setConvertStatus,
} from "../../db/library-store.js";
import type { BookRow } from "../../db/library-types.js";

function flagsFor(sourceFormat: FileType, targetFormat: FileType): readonly string[] {
  return sourceFormat === "pdf" && targetFormat === "epub" ? ["--enable-heuristics"] : [];
}

export const CALIBRE_MISSING_ERROR = "Calibre (ebook-convert) is not installed on the server.";

export function convertedFilePath(id: string, format: FileType): string {
  return filePathFor(id, format);
}

export function inProgressPath(sourceBookId: string, format: FileType): string {
  return join(LIBRARY_FILES_DIR, `${sourceBookId}.converting.${format}`);
}

export const UPLOADING_SUFFIX = ".uploading";

const INTERRUPTED = [
  /\.converting\.[a-z0-9]+$/i,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+\.uploading$/i,
];

export async function sweepInterruptedOutputs(): Promise<number> {
  let removed = 0;
  try {
    for (const name of await readdir(LIBRARY_FILES_DIR)) {
      if (!INTERRUPTED.some((pattern) => pattern.test(name))) continue;
      await discard(join(LIBRARY_FILES_DIR, name));
      removed += 1;
    }
  } catch {
    // A missing directory on a fresh install is not a failure.
  }
  return removed;
}

interface ConvertJob {
  readonly source: BookRow;
  readonly handle: RunningConvert;
  readonly startedAt: string;
  readonly convertedBookId: string;
  readonly targetPath: string;
  cancelled: boolean;
  finishing: boolean;
  ended: Promise<void>;
}

export async function cancelAllConverts(): Promise<number> {
  let cancelled = 0;
  for (const sourceBookId of [...jobs.keys()]) {
    if (await cancelConvert(sourceBookId)) cancelled += 1;
  }
  return cancelled;
}

const jobs = new Map<string, ConvertJob>();

type StatusWrite = { kind: "status"; status: ConvertStatus; error: string | null } | { kind: "reset" };

const pendingStatusWrites = new Map<string, StatusWrite>();

function sqliteErrorCode(cause: unknown): string | null {
  const code: unknown = cause instanceof Error ? (cause as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : null;
}

async function applyStatusWrite(sourceBookId: string, write: StatusWrite): Promise<void> {
  if (write.kind === "reset") await resetConvert(sourceBookId);
  else await setConvertStatus(sourceBookId, write.status, write.error);
}

async function recordStatusWrite(sourceBookId: string, write: StatusWrite): Promise<void> {
  try {
    await applyStatusWrite(sourceBookId, write);
    pendingStatusWrites.delete(sourceBookId);
  } catch (cause) {
    pendingStatusWrites.set(sourceBookId, write);
    const code = sqliteErrorCode(cause);
    const what = write.kind === "reset" ? "reset convert_status to 'none'" : `record convert_status='${write.status}'`;
    console.error(
      `[convert] could not ${what} for book ${sourceBookId} — ` +
        `${code ?? "error"}: ${cause instanceof Error ? cause.message : String(cause)}. ` +
        "The row still says 'running' while nothing is running, so every conversion in the install " +
        "is refused until it is cleared. Queued for replay: the next convert or cancel attempt on " +
        "this process clears it, and the boot reaper clears it at the next restart.",
    );
  }
}

async function flushPendingStatusWrites(): Promise<void> {
  for (const [sourceBookId, write] of [...pendingStatusWrites]) {
    if (jobs.has(sourceBookId)) continue;
    try {
      await applyStatusWrite(sourceBookId, write);
      pendingStatusWrites.delete(sourceBookId);
      console.warn(
        `[convert] recovered: the parked write for book ${sourceBookId} landed; the conversion slot is free again.`,
      );
    } catch {
      // Still failing. Left parked for the next attempt.
    }
  }
}

export type StartConvertResult =
  | { kind: "started"; convertedBookId: string; targetFormat: FileType }
  | { kind: "busy"; message: string; runningBook: BookRow }
  | { kind: "unsupported"; message: string }
  | { kind: "derived"; message: string }
  | { kind: "exists"; message: string; converted: BookRow };

export async function startConvert(source: BookRow): Promise<StartConvertResult> {
  await flushPendingStatusWrites();

  if (source.converted_from !== null) {
    return {
      kind: "derived",
      message: "This book is already a conversion. Convert the original instead.",
    };
  }

  const targetFormat = convertTargetForFormat(source.format);
  if (targetFormat === null) {
    return {
      kind: "unsupported",
      message: "Only PDF and EPUB books can be converted.",
    };
  }

  const existing = await getConvertedBook(source.id);
  if (existing) {
    return {
      kind: "exists",
      message: `“${source.title}” has already been converted.`,
      converted: existing,
    };
  }

  const active = busyWithAnother();
  if (active) return active;

  const startedAt = new Date().toISOString();
  const convertedBookId = randomUUID();
  const targetPath = inProgressPath(source.id, targetFormat);

  try {
    mkdirSync(LIBRARY_FILES_DIR, { recursive: true });
  } catch {
    // A real permissions problem will resurface as a Calibre failure below,
    // which is a row status the person can see — better than a throw here.
  }

  if (!(await claimConvertSlot(source.id, startedAt))) {
    const running = await getRunningConvert();
    return {
      kind: "busy",
      message: running
        ? `“${running.title}” is being converted right now. Only one conversion runs at a time. Try again when it finishes, or cancel it.`
        : "Another conversion is running. Only one conversion runs at a time. Try again in a moment.",
      runningBook: running ?? source,
    };
  }

  const activeAfterClaim = busyWithAnother();
  if (activeAfterClaim) {
    await recordStatusWrite(source.id, { kind: "reset" });
    return activeAfterClaim;
  }

  const handle = startEbookConvert(
    filePathFor(source.id, source.format),
    targetPath,
    CONVERT_JOB_TIMEOUT_MS,
    flagsFor(source.format, targetFormat),
  );
  const job: ConvertJob = {
    source,
    handle,
    startedAt,
    convertedBookId,
    targetPath,
    cancelled: false,
    finishing: false,
    ended: Promise.resolve(),
  };
  jobs.set(source.id, job);

  job.ended = finishJob(targetFormat, job).catch(() => {
    jobs.delete(source.id);
  });

  return { kind: "started", convertedBookId, targetFormat };
}

function busyWithAnother(): Extract<StartConvertResult, { kind: "busy" }> | undefined {
  const [active] = jobs.values();
  if (!active) return undefined;
  return {
    kind: "busy",
    message: `“${active.source.title}” is still finishing. Only one conversion runs at a time. Try again in a moment.`,
    runningBook: active.source,
  };
}

export async function cancelConvert(sourceBookId: string): Promise<boolean> {
  const job = jobs.get(sourceBookId);
  if (!job) {
    await flushPendingStatusWrites();
    return false;
  }
  if (job.finishing) {
    await job.ended;
    return false;
  }
  job.cancelled = true;
  job.handle.cancel();
  await recordStatusWrite(sourceBookId, { kind: "reset" });
  return true;
}

export function isConverting(sourceBookId: string): boolean {
  return jobs.has(sourceBookId);
}

async function abandonIfCancelled(job: ConvertJob): Promise<boolean> {
  if (!job.cancelled) return false;
  await discard(job.targetPath);
  return true;
}

function finishUnlessCancelled(job: ConvertJob): boolean {
  job.finishing = !job.cancelled;
  return job.finishing;
}

async function finishJob(targetFormat: FileType, job: ConvertJob): Promise<void> {
  const source = job.source;
  try {
    const outcome = await job.handle.promise;

    if (await abandonIfCancelled(job)) return;

    switch (outcome.kind) {
      case "missing":
        await fail(source.id, job.targetPath, CALIBRE_MISSING_ERROR);
        return;
      case "timeout":
        await fail(
          source.id,
          job.targetPath,
          "The conversion hit the time limit and was stopped. You can start it again.",
        );
        return;
      case "failed":
        await fail(source.id, job.targetPath, failureMessage(outcome.stderr));
        return;
      case "ok":
        break;
    }

    let sizeBytes: number;
    try {
      ({ size: sizeBytes } = await stat(job.targetPath));
    } catch {
      await fail(source.id, job.targetPath, "Calibre reported success but produced no file.");
      return;
    }

    if (await abandonIfCancelled(job)) return;

    const status =
      source.format === "pdf" && targetFormat === "epub"
        ? await gradeEpub(filePathFor(source.id, source.format), job.targetPath)
        : "ready";

    if (!finishUnlessCancelled(job)) {
      await discard(job.targetPath);
      return;
    }

    const finalPath = convertedFilePath(job.convertedBookId, targetFormat);
    try {
      await rename(job.targetPath, finalPath);
    } catch {
      await fail(source.id, job.targetPath, "The conversion finished but couldn't be saved. Try again.");
      return;
    }

    try {
      await insertConvertedBook({
        id: job.convertedBookId,
        sourceBookId: source.id,
        format: targetFormat,
        sizeBytes,
        now: new Date().toISOString(),
      });
    } catch {
      await fail(source.id, finalPath, "The conversion finished but couldn't be saved. Try again.");
      return;
    }

    await recordStatusWrite(source.id, { kind: "status", status, error: null });
  } catch {
    await recordStatusWrite(source.id, {
      kind: "status",
      status: "failed",
      error: "The conversion failed unexpectedly.",
    });
  } finally {
    jobs.delete(source.id);
  }
}

async function fail(sourceId: string, targetPath: string, message: string): Promise<void> {
  await discard(targetPath);
  await recordStatusWrite(sourceId, { kind: "status", status: "failed", error: message });
}

async function discard(path: string): Promise<void> {
  await rm(path, { force: true }).catch(() => {});
}

function failureMessage(stderr: string): string {
  const detail = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('File "') && line !== "Traceback (most recent call last):")
    .pop();
  const base = "Calibre couldn't convert this book.";
  if (!detail) return base;
  return `${base} ${detail.length > 160 ? `${detail.slice(0, 157)}…` : detail}`;
}

const MIN_CHARS_PER_PAGE = 200;

async function gradeEpub(sourcePdfPath: string, epubPath: string): Promise<ConvertStatus> {
  try {
    const { pdf } = await import("pdf-to-img");
    const doc = await pdf(sourcePdfPath);
    let pages: number;
    try {
      pages = doc.length;
    } finally {
      await doc.destroy();
    }
    if (!Number.isFinite(pages) || pages <= 0) return "ready";

    const need = pages * MIN_CHARS_PER_PAGE;
    return (await extractedTextLength(epubPath, need)) < need ? "poor" : "ready";
  } catch {
    return "ready";
  }
}

async function extractedTextLength(epubPath: string, stopAt: number): Promise<number> {
  const zip = new AdmZip(epubPath);
  let total = 0;
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    if (!/\.(x?html|htm)$/i.test(entry.entryName)) continue;
    total += visibleTextLength(entry.getData().toString("utf8"));
    if (total >= stopAt) break;
  }
  return total;
}

function visibleTextLength(xhtml: string): number {
  return xhtml
    .replace(/<head\b[\s\S]*?<\/head>/gi, " ")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}
