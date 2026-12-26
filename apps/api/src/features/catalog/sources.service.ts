import { GUTENBERG_SOURCES } from "../../config.js";

const USER_AGENT = "Atrium/0.1 (personal library; Project Gutenberg catalog copy)";

export const CATALOG_FEED = "cache/epub/feeds/pg_catalog.csv.gz";
export const COUNTS_FEED = "cache/epub/feeds/rdf-files.tar.bz2";

const epubPath = (id: number) => `cache/epub/${id}/pg${id}-images-3.epub`;

export const coverUrl = (id: number) => new URL(`cache/epub/${id}/pg${id}.cover.medium.jpg`, GUTENBERG_SOURCES[0]).href;

export interface SourceOptions {
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

class SourceStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "SourceStatusError";
    this.status = status;
  }
}

class EmptyFileError extends Error {
  constructor() {
    super("the file is empty");
    this.name = "EmptyFileError";
  }
}

export class SourcesFailedError extends Error {
  readonly notFound: boolean;
  readonly empty: boolean;

  constructor(path: string, failures: { url: string; err: unknown }[]) {
    super(
      `no Gutenberg source served ${path}: ` +
        failures.map(({ url, err }) => `${new URL(url).host}: ${describeError(err)}`).join("; "),
    );
    this.name = "SourcesFailedError";
    this.notFound = failures.every(({ err }) => err instanceof SourceStatusError && err.status === 404);
    this.empty = failures.every(({ err }) => err instanceof EmptyFileError);
  }
}

export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? `: ${err.cause.message}` : "";
  return `${err.message}${cause}`;
}

export async function fetchSource(url: string, options: SourceOptions = {}): Promise<Response> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const response = await fetchImpl(url, { signal: options.signal, headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    await response.body?.cancel();
    throw new SourceStatusError(response.status);
  }
  return response;
}

export function bodyOf(response: Response): AsyncIterable<Uint8Array> {
  if (response.body === null) throw new Error(`${response.url || "a source"} sent no body`);
  return response.body;
}

export async function fromSources<T>(
  path: string,
  attempt: (url: string) => Promise<T>,
  options: { signal?: AbortSignal; final?: (err: unknown) => boolean } = {},
): Promise<T> {
  const failures: { url: string; err: unknown }[] = [];
  for (const base of GUTENBERG_SOURCES) {
    const url = new URL(path, base).href;
    try {
      return await attempt(url);
    } catch (err) {
      if (options.signal?.aborted || options.final?.(err)) throw err;
      failures.push({ url, err });
    }
  }
  throw new SourcesFailedError(path, failures);
}

export class OverCapError extends Error {
  constructor() {
    super("the file is bigger than the cap");
    this.name = "OverCapError";
  }
}

const EPUB_TIMEOUT_MS = 60_000;

async function readCapped(response: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new OverCapError();
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of bodyOf(response)) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new OverCapError();
    chunks.push(Buffer.from(chunk));
  }
  if (total === 0) throw new EmptyFileError();
  return Buffer.concat(chunks);
}

export async function downloadEpub(id: number, maxBytes: number, options: SourceOptions = {}): Promise<Buffer> {
  return fromSources(
    epubPath(id),
    async (url) => {
      const signal = AbortSignal.timeout(EPUB_TIMEOUT_MS);
      const response = await fetchSource(url, { ...options, signal: anySignal(signal, options.signal) });
      return readCapped(response, maxBytes);
    },
    { signal: options.signal, final: (err) => err instanceof OverCapError },
  );
}

export function anySignal(first: AbortSignal, second: AbortSignal | undefined): AbortSignal {
  return second === undefined ? first : AbortSignal.any([first, second]);
}
