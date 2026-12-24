export const LOOKUP_USER_AGENT = "Atrium/0.1 ( https://github.com/gandolh/atrium )";

export const SEARCH_TIMEOUT_MS = 10_000;
export const COVER_TIMEOUT_MS = 15_000;
export const MAX_COVER_BYTES = 8 * 1024 * 1024;

export async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    headers: { "User-Agent": LOOKUP_USER_AGENT, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`);
  return res.json();
}

export class NoCoverError extends Error {}

export async function fetchImage(url: string): Promise<Buffer> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(COVER_TIMEOUT_MS),
    headers: { "User-Agent": LOOKUP_USER_AGENT, Accept: "image/*" },
    redirect: "follow",
  });
  if (res.status === 404) throw new NoCoverError();
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`);

  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_COVER_BYTES) {
    throw new Error("Cover is larger than the cap.");
  }
  if (!res.body) throw new Error("Cover response had no body.");
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength;
    if (total > MAX_COVER_BYTES) throw new Error("Cover is larger than the cap.");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const realClock: Clock = {
  // Not Date.now(): a wall clock that is set back would hold the next request for as long.
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Lets callers through one at a time, in the order they came, with at least the interval between two of them. It counts
 * from the moment the last one was let through, because a timer on a busy machine ends late.
 */
export class RateGate {
  private nextAt = 0;
  private lastInLine: Promise<void> = Promise.resolve();
  private readonly intervalMs: number;
  private readonly clock: Clock;

  constructor(intervalMs: number, clock: Clock = realClock) {
    this.intervalMs = intervalMs;
    this.clock = clock;
  }

  take(): Promise<void> {
    const turn = this.lastInLine.then(() => this.waitUntilNext());
    // A sleep that fails is its own caller's error. The next one still gets a turn.
    this.lastInLine = turn.catch(() => undefined);
    return turn;
  }

  private async waitUntilNext(): Promise<void> {
    let now = this.clock.now();
    while (now < this.nextAt) {
      await this.clock.sleep(this.nextAt - now);
      now = this.clock.now();
    }
    this.nextAt = now + this.intervalMs;
  }
}

export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs: number, maxEntries: number) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.expires <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: Date.now() + this.ttlMs });
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}
