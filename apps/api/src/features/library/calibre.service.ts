import { spawn } from "node:child_process";
import { childProcessEnv } from "../../config.js";

const EBOOK_CONVERT = "ebook-convert";

const CALIBRE_ENV = childProcessEnv({ PYTHONNOUSERSITE: "1" });

export type ConvertOutcome =
  { kind: "ok" } | { kind: "failed"; code: number | null; stderr: string } | { kind: "timeout" } | { kind: "missing" };

export interface RunningConvert {
  readonly promise: Promise<ConvertOutcome>;
  cancel(): boolean;
}

export function startEbookConvert(
  input: string,
  output: string,
  timeoutMs: number,
  args: readonly string[] = [],
): RunningConvert {
  let kill: () => boolean = () => false;

  const promise = new Promise<ConvertOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: ConvertOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };

    const child = spawn(EBOOK_CONVERT, [input, output, ...args], {
      stdio: ["ignore", "ignore", "pipe"],
      env: CALIBRE_ENV,
    });

    kill = () => (settled ? false : child.kill("SIGKILL"));

    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < 8_192) stderr += chunk.toString();
    });

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({ kind: "timeout" });
    }, timeoutMs);

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") {
        finish({ kind: "missing" });
        return;
      }
      finish({ kind: "failed", code: null, stderr: err.message });
    });

    child.on("close", (code) => {
      if (code === 0) {
        finish({ kind: "ok" });
        return;
      }
      finish({ kind: "failed", code, stderr });
    });
  });

  return { promise, cancel: () => kill() };
}

export function runEbookConvert(
  input: string,
  output: string,
  timeoutMs: number,
  args: readonly string[] = [],
): Promise<ConvertOutcome> {
  return startEbookConvert(input, output, timeoutMs, args).promise;
}

export function isCalibreAvailable(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (available: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(available);
    };

    const child = spawn(EBOOK_CONVERT, ["--version"], {
      stdio: "ignore",
      env: CALIBRE_ENV,
    });
    child.on("error", () => done(false));
    child.on("close", (code) => done(code === 0));
  });
}
