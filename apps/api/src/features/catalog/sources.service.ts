import { GUTENBERG_SOURCES } from "../../config.js";

/**
 * Where Project Gutenberg's files come from, and the one place the catalog
 * talks to it: the two feeds the catalog copy is built from, each book's EPUB,
 * and the cover URL the browser loads.
 *
 * Every file is tried on each source in `GUTENBERG_SOURCES` order, the PGLAF
 * mirror first and gutenberg.org second (D64), and the first that serves it
 * whole wins. On 2026-11-29 gutenberg.org was down for maintenance while the
 * mirror served everything, which is the case the order is for.
 *
 * Paths are built from the book id, never taken from anywhere else:
 * `cache/epub/<id>/pg<id>-images-3.epub` and the cover beside it. Gutenberg
 * asks automated clients to use the feeds and the mirrors rather than its web
 * pages, and these are exactly those files.
 */

/** Names Atrium on every request; Gutenberg's mirrors log it. */
const USER_AGENT = "Atrium/0.1 (personal library; Project Gutenberg catalog copy)";

/** The catalog CSV, about 6 MB. */
export const CATALOG_FEED = "cache/epub/feeds/pg_catalog.csv.gz";
/** The RDF tarball the download counts come from, about 130 MB. */
export const COUNTS_FEED = "cache/epub/feeds/rdf-files.tar.bz2";

/** A book's EPUB 3 with images, the edition Gutenberg links first. */
const epubPath = (id: number) => `cache/epub/${id}/pg${id}-images-3.epub`;

/**
 * The cover image beside a book's EPUB, on the first source. The browser loads
 * it directly; a book without one fails to load and the card shows its
 * typographic tile instead.
 */
export const coverUrl = (id: number) => new URL(`cache/epub/${id}/pg${id}.cover.medium.jpg`, GUTENBERG_SOURCES[0]).href;

export interface SourceOptions {
  /** Defaults to the global `fetch`, read on each call so a test can replace it. */
  fetch?: typeof fetch;
  /** Ends every attempt; the server's shutdown and the timeouts use it. */
  signal?: AbortSignal;
}

/** A source answered, but not with the file. */
class SourceStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "SourceStatusError";
    this.status = status;
  }
}

/** Every source failed; `message` names each one's reason, in order. */
export class SourcesFailedError extends Error {
  /** Every source answered 404: the file does not exist, which is an answer rather than an outage. */
  readonly notFound: boolean;

  constructor(path: string, failures: { url: string; err: unknown }[]) {
    super(
      `no Gutenberg source served ${path}: ` +
        failures.map(({ url, err }) => `${new URL(url).host}: ${describeError(err)}`).join("; "),
    );
    this.name = "SourcesFailedError";
    this.notFound = failures.every(({ err }) => err instanceof SourceStatusError && err.status === 404);
  }
}

/** A short reason: `fetch failed` says nothing until its cause is added. */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? `: ${err.cause.message}` : "";
  return `${err.message}${cause}`;
}

/**
 * GET one file from one source. Resolves once the status is in, with a body
 * still to read; throws `SourceStatusError` on anything but a 2xx.
 */
export async function fetchSource(url: string, options: SourceOptions = {}): Promise<Response> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const response = await fetchImpl(url, { signal: options.signal, headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    await response.body?.cancel();
    throw new SourceStatusError(response.status);
  }
  return response;
}

/** A response body as the byte stream the readers take. */
export function bodyOf(response: Response): AsyncIterable<Uint8Array> {
  if (response.body === null) throw new Error(`${response.url || "a source"} sent no body`);
  return response.body as unknown as AsyncIterable<Uint8Array>;
}

/**
 * Run `attempt` on `path` at each source in turn until one resolves. The whole
 * attempt counts, the body included, so a download cut halfway moves on to the
 * next source. Throws `SourcesFailedError` when every source failed, and
 * rethrows at once an error `final` accepts (a file over the size cap is as
 * big everywhere) or any error once `signal` has aborted.
 */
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

/** The download is bigger than the cap it was given (mapped to a 413). */
export class OverCapError extends Error {
  constructor() {
    super("the file is bigger than the cap");
    this.name = "OverCapError";
  }
}

/**
 * How long one source may take over one EPUB before the next is tried. An
 * illustrated edition runs to tens of MB (Pride and Prejudice's was 24.9 MB on
 * 2026-11-30), which 30 s allowed only above about 0.8 MB/s. Two sources at a
 * minute each stay inside the server's connection timeout, which the waiting
 * request is silent against.
 */
const EPUB_TIMEOUT_MS = 60_000;

/**
 * Read a body into memory, aborting past `maxBytes`. Buffered, like an upload,
 * because extraction reads the whole book; the cap is the upload limit, so
 * memory stays bounded. A declared length over the cap fails before reading.
 */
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
  return Buffer.concat(chunks);
}

/**
 * Download one book's EPUB, trying each source. Throws `OverCapError` for a
 * book over `maxBytes` and `SourcesFailedError` when no source served it, with
 * `notFound` set when each of them answered 404.
 */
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

/** One signal that aborts when either does. */
export function anySignal(first: AbortSignal, second: AbortSignal | undefined): AbortSignal {
  return second === undefined ? first : AbortSignal.any([first, second]);
}
