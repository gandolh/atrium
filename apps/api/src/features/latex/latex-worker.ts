import { parentPort, workerData } from "node:worker_threads";
import { compile, createLatinModernProvider, createMathRenderer } from "@ebook-reader/typeset";
import type { AbortLike } from "@ebook-reader/typeset";
import { loadLatinModernBytes } from "@ebook-reader/typeset/fonts/node";
import type { Diagnostic } from "@ebook-reader/shared";

export interface LatexWorkerRequest {
  files: Record<string, Uint8Array>;
  entrypoint: string;
  maxOutputBytes: number;
  deadline: number;
}

export interface LatexWorkerStats {
  pages: number;
  steps: number;
  bytes: number;
}

export type LatexWorkerResponse =
  | {
      ok: true;
      pdf: Uint8Array | null;
      diagnostics: Diagnostic[];
      stats: LatexWorkerStats;
      timedOut: boolean;
    }
  | { ok: false; message: string };

const CLOCK_POLL_INTERVAL = 1024;

interface WorkerSignal extends AbortLike {
  readonly timedOut: boolean;
}

function createWorkerSignal(deadline: number): WorkerSignal {
  let timedOut = false;
  let polls = 0;

  return {
    get timedOut(): boolean {
      return timedOut;
    },
    get aborted(): boolean {
      if (timedOut) return true;
      if (polls++ % CLOCK_POLL_INTERVAL !== 0) return false;
      timedOut = Date.now() >= deadline;
      return timedOut;
    },
  };
}

async function runEngine(request: LatexWorkerRequest): Promise<LatexWorkerResponse> {
  const signal = createWorkerSignal(request.deadline);
  const fonts = createLatinModernProvider(loadLatinModernBytes());
  const math = await createMathRenderer();

  const result = compile(request.files, request.entrypoint, {
    signal,
    math,
    maxOutputBytes: request.maxOutputBytes,
    fonts,
  });

  return {
    ok: true,
    pdf: result.pdf,
    diagnostics: result.diagnostics,
    stats: result.stats,
    timedOut: signal.timedOut,
  };
}

const port = parentPort;
if (port === null) {
  throw new Error("latex-worker.ts is a worker_threads entry point and must be spawned by latex-compile.ts");
}

let response: LatexWorkerResponse;
try {
  response = await runEngine(workerData as LatexWorkerRequest);
} catch (cause) {
  response = {
    ok: false,
    message: cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause),
  };
}
port.postMessage(response);
