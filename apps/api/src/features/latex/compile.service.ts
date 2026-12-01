import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import {
  compileStatusSchema,
  diagnosticSchema,
  type CompileStatus,
  type Diagnostic,
  type LatexCompileResult,
} from "@ebook-reader/shared";
import { LATEX_MAX_OUTPUT_BYTES, LATEX_MAX_PROJECT_BYTES, LATEX_TIMEOUT_MS } from "../../config.js";
import { projectDirFor } from "../../lib/paths.js";
import {
  getRunningLatexCompile,
  setLatexCompileStatus,
  touchLatexProject,
  type LatexProjectRow,
} from "../../db/latex-store.js";
import type { LatexWorkerRequest, LatexWorkerResponse } from "./latex-worker.js";

export const LATEX_BUILD_DIR_NAME = ".atrium-build";

export function latexBuildDirFor(projectId: string): string {
  return join(projectDirFor(projectId), LATEX_BUILD_DIR_NAME);
}

export function draftPdfPathFor(projectId: string): string {
  return join(latexBuildDirFor(projectId), "out.pdf");
}

export function compileLogPathFor(projectId: string): string {
  return join(latexBuildDirFor(projectId), "compile.log");
}

export function compileDiagnosticsPathFor(projectId: string): string {
  return join(latexBuildDirFor(projectId), "diagnostics.json");
}

export function isBuildArtifactPath(relativePath: string): boolean {
  return relativePath === LATEX_BUILD_DIR_NAME || relativePath.startsWith(`${LATEX_BUILD_DIR_NAME}/`);
}

interface CompileSignal {
  cancel(): void;
  timeOut(): void;
  readonly timedOut: boolean;
  readonly cancelled: boolean;
  readonly aborted: boolean;
}

function createCompileSignal(deadline: number): CompileSignal {
  let cancelled = false;
  let timedOut = false;

  return {
    cancel(): void {
      cancelled = true;
    },
    timeOut(): void {
      timedOut = true;
    },
    get cancelled(): boolean {
      return cancelled;
    },
    get timedOut(): boolean {
      return timedOut;
    },
    get aborted(): boolean {
      if (cancelled || timedOut) return true;
      timedOut = Date.now() >= deadline;
      return timedOut;
    },
  };
}

const MAX_TREE_DEPTH = 32;
const MAX_TREE_FILES = 5_000;

interface ProjectTree {
  files: Record<string, Uint8Array>;
  diagnostics: Diagnostic[];
  bytes: number;
}

async function readProjectTree(projectDir: string): Promise<ProjectTree> {
  const files: Record<string, Uint8Array> = {};
  const diagnostics: Diagnostic[] = [];
  let bytes = 0;
  let count = 0;
  let truncated = false;

  const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
    if (truncated) return;
    if (depth > MAX_TREE_DEPTH) {
      diagnostics.push(
        wholeProject(
          `directory nesting deeper than ${MAX_TREE_DEPTH} levels was not read (at \`${prefix}\`)`,
          "warning",
          "limit-exceeded",
        ),
      );
      return;
    }

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (truncated) return;
      const relativePath = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (depth === 0 && entry.name === LATEX_BUILD_DIR_NAME) continue;

      if (entry.isSymbolicLink()) {
        diagnostics.push(
          wholeProject(
            `\`${relativePath}\` is a symbolic link and was not read — project files must be real files inside the project`,
            "warning",
            "unsupported",
          ),
        );
        continue;
      }

      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), relativePath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;

      if (count >= MAX_TREE_FILES) {
        truncated = true;
        diagnostics.push(
          wholeProject(
            `the project has more than ${MAX_TREE_FILES} files; the rest were not read`,
            "error",
            "limit-exceeded",
          ),
        );
        return;
      }

      let data: Buffer;
      try {
        data = await readFile(join(dir, entry.name));
      } catch {
        diagnostics.push(wholeProject(`\`${relativePath}\` could not be read`, "warning", "missing-file"));
        continue;
      }

      bytes += data.byteLength;
      if (bytes > LATEX_MAX_PROJECT_BYTES) {
        truncated = true;
        diagnostics.push(
          wholeProject(
            `the project's files exceed the ${LATEX_MAX_PROJECT_BYTES}-byte limit; it was not compiled`,
            "error",
            "limit-exceeded",
          ),
        );
        return;
      }

      files[relativePath] = new Uint8Array(data);
      count += 1;
    }
  };

  await walk(projectDir, "", 0);
  return { files, diagnostics, bytes };
}

function wholeProject(
  message: string,
  severity: "error" | "warning",
  code: Diagnostic["code"] = "missing-file",
): Diagnostic {
  return { file: "", line: 0, severity, message, code };
}

interface CompileJob {
  readonly projectId: string;
  readonly subject: string;
  readonly project: LatexProjectRow;
  readonly signal: CompileSignal;
  readonly startedAt: number;
  readonly deadline: number;
  worker: Worker | null;
  stopReason: StopReason | null;
  done: Promise<LatexCompileResult> | null;
}

const jobs = new Map<string, CompileJob>();

const pendingStatusWrites = new Map<string, CompileStatus>();

/** `better-sqlite3` hangs a `code` (`SQLITE_BUSY`, `SQLITE_FULL`, …) on the
 *  errors it throws. That string is the difference between "the database was
 *  busy" and "there is a bug in the SQL", so it is reported by name. */
function sqliteErrorCode(cause: unknown): string | null {
  const code: unknown = cause instanceof Error ? (cause as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : null;
}

async function releaseCompileRow(projectId: string, status: CompileStatus): Promise<void> {
  try {
    const matched = await setLatexCompileStatus(projectId, status);
    pendingStatusWrites.delete(projectId);
    if (!matched) return;
    await touchLatexProject(projectId, new Date().toISOString());
  } catch (cause) {
    pendingStatusWrites.set(projectId, status);
    const code = sqliteErrorCode(cause);
    console.error(
      `[latex] could not record compile_status='${status}' for project ${projectId} — ` +
        `${code === null ? describeCause(cause) : `${code}: ${describeCause(cause)}`}. ` +
        "The row still says 'running' while nothing is running, so this account's compile slot is " +
        "held in the DATABASE (the in-process slot is already free). Queued for replay: the next " +
        "compile attempt on this process will clear it, and reapInterruptedLatexCompiles clears it " +
        "at the next restart.",
    );
  }
}

async function flushPendingStatusWrites(): Promise<void> {
  for (const [projectId, status] of [...pendingStatusWrites]) {
    if (jobs.has(projectId)) {
      pendingStatusWrites.delete(projectId);
      continue;
    }
    try {
      await setLatexCompileStatus(projectId, status);
      pendingStatusWrites.delete(projectId);
      console.warn(
        `[latex] recovered: compile_status='${status}' finally recorded for project ${projectId}; ` +
          "the compile slot it was holding is free again.",
      );
    } catch {
      // Still broken. Leave it queued — the next compile attempt tries again.
    }
  }
}

export type StartLatexCompileResult =
  | { kind: "started"; done: Promise<LatexCompileResult> }
  | { kind: "busy"; message: string; runningProject: LatexProjectRow };

export async function startLatexCompile(project: LatexProjectRow, subject: string): Promise<StartLatexCompileResult> {
  await flushPendingStatusWrites();

  const running = await getRunningLatexCompile(subject);
  if (running) {
    return {
      kind: "busy",
      message: busyMessage(running, project),
      runningProject: running,
    };
  }
  const inProcess = runningLatexCompileInProcess(subject);
  if (inProcess) {
    return {
      kind: "busy",
      message: busyMessage(inProcess, project),
      runningProject: inProcess,
    };
  }

  const startedAt = Date.now();
  const deadline = startedAt + LATEX_TIMEOUT_MS;
  const job: CompileJob = {
    projectId: project.id,
    subject,
    project,
    signal: createCompileSignal(deadline),
    startedAt,
    deadline,
    worker: null,
    stopReason: null,
    done: null,
  };

  jobs.set(project.id, job);
  job.done = scheduleCompile(job);

  try {
    await setLatexCompileStatus(project.id, "running");
    pendingStatusWrites.delete(project.id);
  } catch (cause) {
    cancelLatexCompile(project.id);
    await job.done.catch(() => undefined);
    throw cause;
  }

  return { kind: "started", done: job.done };
}

function busyMessage(running: LatexProjectRow, requested: LatexProjectRow): string {
  if (running.id === requested.id) {
    return "This project is already compiling. Only one compile runs at a time on your account — wait for it to finish, or cancel it and try again.";
  }
  if (running.profile_id === requested.profile_id) {
    return `“${running.title}” is already compiling, and only one compile runs at a time on your account — wait for it to finish, or cancel the compile on “${running.title}”, then try again.`;
  }
  return `Another profile on your account is compiling “${running.title}”. Only one compile runs at a time on the account — wait for it to finish and try again.`;
}

function scheduleCompile(job: CompileJob): Promise<LatexCompileResult> {
  return new Promise<LatexCompileResult>((resolve) => {
    setImmediate(() => {
      void runCompile(job).then(resolve);
    });
  });
}

export function cancelLatexCompile(projectId: string): boolean {
  const job = jobs.get(projectId);
  if (!job) return false;
  job.signal.cancel();
  stopWorker(job, "cancelled");
  return true;
}

export async function cancelAndSettleLatexCompile(projectId: string): Promise<boolean> {
  const job = jobs.get(projectId);
  if (!job) return false;
  cancelLatexCompile(projectId);
  await job.done?.catch(() => undefined);
  return true;
}

export function cancelAllLatexCompiles(): number {
  let cancelled = 0;
  for (const projectId of [...jobs.keys()]) {
    if (cancelLatexCompile(projectId)) cancelled += 1;
  }
  return cancelled;
}

export function isCompilingLatexProject(projectId: string): boolean {
  return jobs.has(projectId);
}

export function runningLatexCompileInProcess(subject: string): LatexProjectRow | null {
  for (const job of jobs.values()) {
    if (job.subject === subject) return job.project;
  }
  return null;
}

async function runCompile(job: CompileJob): Promise<LatexCompileResult> {
  let outcome: LatexCompileResult;
  let status: CompileStatus = "failed";

  try {
    outcome = await compileAndPersist(job);
    status = outcome.status;
  } catch (cause) {
    const diagnostics: Diagnostic[] = [
      wholeProject(`the compile failed unexpectedly — ${describeCause(cause)}`, "error", "internal"),
    ];
    outcome = {
      status: "failed",
      log: renderLog(job, diagnostics, null, Date.now() - job.startedAt),
      diagnostics,
    };
    status = "failed";
    await persistOutcome(job.projectId, outcome, null).catch(() => {});
  } finally {
    jobs.delete(job.projectId);
    stopWorker(job, "abandoned");
    await releaseCompileRow(job.projectId, status);
  }

  return outcome;
}

async function compileAndPersist(job: CompileJob): Promise<LatexCompileResult> {
  const projectDir = projectDirFor(job.projectId);
  const tree = await readProjectTree(projectDir);
  const diagnostics: Diagnostic[] = [...tree.diagnostics];

  if (job.signal.aborted) {
    diagnostics.push(abortDiagnostic(job));
    return finish(job, diagnostics, null, null);
  }

  if (diagnostics.some((d) => d.severity === "error")) {
    return finish(job, diagnostics, null, null);
  }

  const result = await runEngineInWorker(job, tree.files);

  for (const d of result.diagnostics) diagnostics.push(d);

  if (job.signal.timedOut) {
    diagnostics.push(
      wholeProject(
        `the compile hit the ${LATEX_TIMEOUT_MS}ms wall-clock limit and was stopped — this is the outer backstop, not the step budget`,
        "error",
        "stopped",
      ),
    );
  }

  await ensureBuildDir(job.projectId);
  if (job.signal.cancelled && job.stopReason === null) {
    diagnostics.push(
      wholeProject(
        "the compile was cancelled just as it finished typesetting, so its output was discarded",
        "error",
        "stopped",
      ),
    );
    return finish(job, diagnostics, null, null);
  }

  return finish(job, diagnostics, result.pdf, result.stats);
}

function abortDiagnostic(job: CompileJob): Diagnostic {
  return job.signal.timedOut
    ? wholeProject(`the compile hit the ${LATEX_TIMEOUT_MS}ms wall-clock limit before it started`, "error", "stopped")
    : wholeProject("the compile was cancelled", "error", "stopped");
}

interface EngineStats {
  pages: number;
  steps: number;
  bytes: number;
}

type StopReason = "cancelled" | "timed-out" | "abandoned";

const TERMINATE_GRACE_MS = 5_000;

const WORKER_ENTRY = ((): URL => {
  const here = new URL(import.meta.url);
  return new URL(here.pathname.endsWith(".ts") ? "./latex-worker.ts" : "./latex-worker.js", here);
})();

interface EngineOutcome {
  pdf: Uint8Array | null;
  diagnostics: Diagnostic[];
  stats: EngineStats | null;
}

async function runEngineInWorker(job: CompileJob, files: Record<string, Uint8Array>): Promise<EngineOutcome> {
  const request: LatexWorkerRequest = {
    files,
    entrypoint: job.project.entrypoint,
    maxOutputBytes: LATEX_MAX_OUTPUT_BYTES,
    deadline: job.deadline,
  };

  let worker: Worker;
  try {
    worker = new Worker(WORKER_ENTRY, { workerData: request });
  } catch (cause) {
    return internalOutcome(
      `the typesetting worker could not be started (${WORKER_ENTRY.pathname}) — ${describeCause(cause)}`,
    );
  }

  job.worker = worker;

  return await new Promise<EngineOutcome>((resolve) => {
    const terminateTimer = setTimeout(
      () => {
        if (job.worker === null) return;
        job.signal.timeOut();
        stopWorker(job, "timed-out");
      },
      Math.max(0, job.deadline + TERMINATE_GRACE_MS - Date.now()),
    );
    terminateTimer.unref();

    let settled = false;
    const settle = (outcome: EngineOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(terminateTimer);
      resolve(outcome);
    };

    worker.on("message", (message: LatexWorkerResponse) => {
      const stoppedBy = job.stopReason;
      job.worker = null;
      void worker.terminate();

      if (stoppedBy !== null) {
        settle({ pdf: null, diagnostics: [stopDiagnostic(stoppedBy)], stats: null });
        return;
      }

      if (!message.ok) {
        settle(internalOutcome(`the typesetting worker failed — ${message.message}`));
        return;
      }

      if (message.timedOut) job.signal.timeOut();

      settle({ pdf: message.pdf, diagnostics: message.diagnostics, stats: message.stats });
    });

    worker.on("error", (cause) => {
      job.worker = null;
      settle(internalOutcome(`the typesetting worker crashed — ${describeCause(cause)}`));
    });

    worker.on("exit", (code) => {
      job.worker = null;
      if (settled) return;

      const reason = job.stopReason;
      if (reason !== null) {
        settle({ pdf: null, diagnostics: [stopDiagnostic(reason)], stats: null });
        return;
      }
      settle(
        internalOutcome(
          `the typesetting worker exited without producing a result (exit code ${code}) — the document was not compiled`,
        ),
      );
    });
  });
}

function stopWorker(job: CompileJob, reason: StopReason): void {
  const worker = job.worker;
  if (worker === null) return;
  job.stopReason = reason;
  job.worker = null;
  void worker.terminate();
}

function stopDiagnostic(reason: StopReason): Diagnostic {
  switch (reason) {
    case "cancelled":
      return wholeProject("the compile was cancelled while the document was being typeset", "error", "stopped");
    case "timed-out":
      return wholeProject(
        `the typesetting thread was killed ${TERMINATE_GRACE_MS}ms past the limit, so no engine report of where it stopped was kept`,
        "error",
        "stopped",
      );
    case "abandoned":
      return wholeProject("the compile was abandoned and its typesetting thread stopped", "error", "stopped");
  }
}

function internalOutcome(message: string): EngineOutcome {
  return { pdf: null, diagnostics: [wholeProject(message, "error", "internal")], stats: null };
}

function describeCause(cause: unknown): string {
  return cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
}

async function finish(
  job: CompileJob,
  diagnostics: Diagnostic[],
  pdf: Uint8Array | null,
  stats: EngineStats | null,
): Promise<LatexCompileResult> {
  const failed = pdf === null || diagnostics.some((d) => d.severity === "error");
  const status: CompileStatus = failed ? "failed" : "ready";
  const log = renderLog(job, diagnostics, stats, Date.now() - job.startedAt);
  const outcome: LatexCompileResult = { status, log, diagnostics };

  await persistOutcome(job.projectId, outcome, status === "ready" ? pdf : null);
  return outcome;
}

const storedOutcomeSchema = z.object({
  status: compileStatusSchema,
  compiledAt: z.string(),
  diagnostics: z.array(diagnosticSchema),
});

async function ensureBuildDir(projectId: string): Promise<void> {
  await mkdir(latexBuildDirFor(projectId), { recursive: true });
}

async function persistOutcome(projectId: string, outcome: LatexCompileResult, pdf: Uint8Array | null): Promise<void> {
  await ensureBuildDir(projectId);

  const stored: z.infer<typeof storedOutcomeSchema> = {
    status: outcome.status,
    compiledAt: new Date().toISOString(),
    diagnostics: outcome.diagnostics,
  };

  if (pdf !== null) await writeAtomic(draftPdfPathFor(projectId), pdf);
  await writeAtomic(compileLogPathFor(projectId), outcome.log);
  await writeAtomic(compileDiagnosticsPathFor(projectId), `${JSON.stringify(stored, null, 2)}\n`);
}

export async function writeAtomic(path: string, data: Uint8Array | string): Promise<void> {
  const temp = `${path}.tmp`;
  try {
    await writeFile(temp, data);
    await rename(temp, path);
  } catch (cause) {
    await rm(temp, { force: true }).catch(() => {});
    throw cause;
  }
}

export async function readLatexCompileResult(projectId: string): Promise<LatexCompileResult | null> {
  let raw: string;
  try {
    raw = await readFile(compileDiagnosticsPathFor(projectId), "utf8");
  } catch {
    return null;
  }

  let stored: z.infer<typeof storedOutcomeSchema>;
  try {
    const parsed = storedOutcomeSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    stored = parsed.data;
  } catch {
    return null;
  }

  const log = await readFile(compileLogPathFor(projectId), "utf8").catch(() => "");
  return { status: stored.status, log, diagnostics: stored.diagnostics };
}

export async function removeLatexBuildArtifacts(projectId: string): Promise<void> {
  await rm(latexBuildDirFor(projectId), { recursive: true, force: true }).catch(() => {});
}

function renderLog(job: CompileJob, diagnostics: Diagnostic[], stats: EngineStats | null, elapsedMs: number): string {
  const lines: string[] = [
    "Atrium typesetting engine",
    `project:    ${job.project.title}`,
    `entrypoint: ${job.project.entrypoint}`,
    `started:    ${new Date(job.startedAt).toISOString()}`,
    "",
  ];

  if (diagnostics.length === 0) {
    lines.push("No diagnostics.");
  } else {
    for (const d of diagnostics) lines.push(formatDiagnostic(d));
  }

  const errors = diagnostics.filter((d) => d.severity === "error").length;
  const warnings = diagnostics.filter((d) => d.severity === "warning").length;
  lines.push("");
  if (stats !== null) {
    lines.push(`${stats.pages} page(s), ${stats.steps} step(s), ${stats.bytes} byte(s) of PDF`);
  }
  lines.push(`${errors} error(s), ${warnings} warning(s), ${elapsedMs}ms`);
  return `${lines.join("\n")}\n`;
}

function formatDiagnostic(d: Diagnostic): string {
  const where =
    d.file === ""
      ? "<project>"
      : d.line === 0
        ? d.file
        : `${d.file}:${d.line}${d.column === undefined ? "" : `:${d.column}`}`;
  const code = d.code === undefined ? "" : ` [${d.code}]`;
  return `${where}: ${d.severity}: ${d.message}${code}`;
}
