import { uploadCover } from "./library-api";

export type VideoCoverSource =
  | { kind: "file"; file: File }
  | {
      kind: "url";
      url: string;
      crossOrigin?: "anonymous" | "use-credentials";
    };

export interface CaptureVideoFrameOptions {
  fractions?: number[];
}

const DEFAULT_FRACTIONS = [0.1, 0.25, 0.5];

const MAX_EDGE = 640;

const JPEG_QUALITY = 0.85;

const METADATA_TIMEOUT_MS = 15_000;
const SEEK_TIMEOUT_MS = 8_000;
const OVERALL_BUDGET_MS = 20_000;
const REPAINT_WAIT_MS = 120;
/** Ceiling on the real playback the iOS prime cycle is allowed to burn. */
const PRIME_TIMEOUT_MS = 1_200;

const MIN_LUMA_VARIANCE = 4;

export async function captureVideoFrame(
  source: VideoCoverSource,
  options?: CaptureVideoFrameOptions,
): Promise<Blob | null> {
  let objectUrl: string | null = null;
  const video = document.createElement("video");
  const canvas = document.createElement("canvas");

  try {
    video.muted = true;
    video.playsInline = true; // iOS: without this a play() attempt goes fullscreen
    video.preload = source.kind === "file" ? "auto" : "metadata";

    if (source.kind === "file") {
      objectUrl = URL.createObjectURL(source.file);
      video.src = objectUrl;
    } else {
      if (source.crossOrigin) video.crossOrigin = source.crossOrigin;
      video.src = source.url;
    }

    if (video.readyState < HAVE_METADATA) {
      await waitForEvent(video, "loadedmetadata", METADATA_TIMEOUT_MS);
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return null;

    const deadline = Date.now() + OVERALL_BUDGET_MS;

    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    const drawAndScore = (): number => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return lumaVariance(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    };

    let best: Blob | null = null;
    let bestScore = -1;
    // The iOS prime cycle is paid at most once per capture, and only once a
    // draw has actually come back blank — see the third branch below.
    let primed = false;

    for (const time of candidateTimes(video.duration, options?.fractions ?? DEFAULT_FRACTIONS)) {
      if (Date.now() > deadline) break;
      try {
        await seekTo(video, time, deadline);
        let score = drawAndScore();
        if (score < MIN_LUMA_VARIANCE) {
          await nextFrame(video);
          score = drawAndScore();
        }
        if (score < MIN_LUMA_VARIANCE && !primed) {
          // Still nothing. The remaining explanation is the iOS one: mobile
          // Safari has historically refused to paint at all from a video that
          // has never played, and a muted + playsInline play()/pause() cycle is
          // the known mitigation (D40 item 1's whole reason for existing).
          //
          // Deliberately LAZY rather than unconditional: on the `url` variant
          // the prime competes with the element the user is watching, so a
          // browser that paints from a seek alone — every desktop engine — must
          // never pay for it. A device that needs it fails the two draws above
          // first, which is the signal, and then pays once per capture.
          //
          // play() moved the playhead, so re-seek to the candidate before
          // drawing. Both calls clamp to `deadline`, so this cannot escape the
          // budget; if it exhausts it, the loop's guard stops the next candidate.
          primed = true;
          await primeDecoder(video, deadline);
          await seekTo(video, time, deadline);
          await nextFrame(video);
          score = drawAndScore();
        }
        if (score <= bestScore || score < MIN_LUMA_VARIANCE) continue;
        const blob = await canvasToJpeg(canvas);
        if (!blob) return best;
        best = blob;
        bestScore = score;
      } catch (err) {
        if (isSecurityError(err)) return null;
      }
    }

    return best;
  } catch {
    return null;
  } finally {
    try {
      video.pause();
    } catch {
      /* pause() on a never-started element is harmless either way */
    }
    video.removeAttribute("src");
    try {
      video.load();
    } catch {
      /* best-effort teardown; nothing above depends on it */
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    canvas.width = 0;
    canvas.height = 0;
  }
}

const inFlight = new Set<string>();
const attempts = new Map<string, number>();
const MAX_ATTEMPTS_PER_SESSION = 2;

export interface VideoCoverCaptureOutcome {
  attempted: boolean;
  stored: boolean;
  declined?: "in-flight" | "attempts-spent";
}

export async function captureAndUploadVideoCover(
  bookId: string,
  source: VideoCoverSource,
  options?: CaptureVideoFrameOptions,
): Promise<VideoCoverCaptureOutcome> {
  if (inFlight.has(bookId)) return { attempted: false, stored: false, declined: "in-flight" };
  const priorAttempts = attempts.get(bookId) ?? 0;
  if (priorAttempts >= MAX_ATTEMPTS_PER_SESSION) {
    return { attempted: false, stored: false, declined: "attempts-spent" };
  }
  inFlight.add(bookId);
  attempts.set(bookId, priorAttempts + 1);
  try {
    const frame = await captureVideoFrame(source, options);
    if (!frame) return { attempted: true, stored: false };
    await uploadCover(bookId, frame);
    attempts.set(bookId, MAX_ATTEMPTS_PER_SESSION);
    return { attempted: true, stored: true };
  } catch {
    return { attempted: true, stored: false };
  } finally {
    inFlight.delete(bookId);
  }
}

const HAVE_METADATA = 1;
const HAVE_CURRENT_DATA = 2;

function waitForEvent(video: HTMLVideoElement, event: string, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const ac = new AbortController();
    let timer = 0;
    const settle = (fn: () => void) => {
      ac.abort();
      window.clearTimeout(timer);
      fn();
    };
    timer = window.setTimeout(
      () => settle(() => reject(new Error(`video-cover: timed out waiting for ${event}`))),
      timeoutMs,
    );
    video.addEventListener(event, () => settle(resolve), { signal: ac.signal });
    video.addEventListener(
      "error",
      () => settle(() => reject(new Error(`video-cover: media error waiting for ${event}`))),
      { signal: ac.signal },
    );
  });
}

/**
 * The iOS "paint something first" cycle. Bounded and swallowed: a refused
 * autoplay, a stall, or a browser that needs none of this must all fall
 * through to the seeks.
 *
 * Called **only after a draw has come back blank**, never up front: on the
 * `url` variant this is real playback of the very stream the user is watching,
 * so it is a cost only the devices that actually need it should pay. `deadline`
 * caps it against what is left of the sampling budget on top of
 * `PRIME_TIMEOUT_MS`, so a slow start cannot eat the remaining candidates.
 */
async function primeDecoder(video: HTMLVideoElement, deadline: number): Promise<void> {
  const budget = Math.min(PRIME_TIMEOUT_MS, deadline - Date.now());
  if (budget <= 0) return;
  try {
    const started = video.play() as Promise<void> | undefined;
    if (!started) return;
    await Promise.race([started, sleep(budget)]);
  } catch {
    /* autoplay refused — expected on some policies, and not fatal */
  } finally {
    try {
      video.pause();
    } catch {
      /* ignore */
    }
  }
}

function candidateTimes(duration: number, fractions: number[]): number[] {
  if (!Number.isFinite(duration) || duration <= 0) return [0];
  const last = Math.max(0, duration - 0.05);
  const seen = new Set<number>();
  const times: number[] = [];
  for (const fraction of fractions) {
    const time = Math.round(Math.min(Math.max(fraction * duration, 0), last) * 1000) / 1000;
    if (seen.has(time)) continue;
    seen.add(time);
    times.push(time);
  }
  return times.length ? times : [0];
}

async function seekTo(video: HTMLVideoElement, time: number, deadline: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.001) {
    if (video.readyState >= HAVE_CURRENT_DATA) return;
    await waitForEvent(video, "loadeddata", seekBudget(deadline));
    return;
  }
  const seeked = waitForEvent(video, "seeked", seekBudget(deadline));
  try {
    video.currentTime = time;
  } catch (err) {
    void seeked.catch(() => {});
    throw err;
  }
  await seeked;
  if (video.readyState < HAVE_CURRENT_DATA) {
    // NOT `loadeddata`: it fires at most once per load, and a `seeked` having
    // already fired means it has necessarily fired too, so waiting for it here
    // could only ever time out. `canplay` is the event that fires on a
    // RE-entry to HAVE_CURRENT_DATA, which is what this branch is waiting on.
    // (Per spec a decoder should not report HAVE_METADATA at `seeked` at all,
    // so this is a belt-and-braces path either way.)
    await waitForEvent(video, "canplay", seekBudget(deadline));
  }
}

function seekBudget(deadline: number): number {
  return Math.max(0, Math.min(SEEK_TIMEOUT_MS, deadline - Date.now()));
}

interface RvfcCapable {
  requestVideoFrameCallback: (callback: () => void) => number;
}
function nextFrame(video: HTMLVideoElement): Promise<void> {
  const request = (video as HTMLVideoElement & Partial<RvfcCapable>).requestVideoFrameCallback;
  if (typeof request !== "function") return sleep(REPAINT_WAIT_MS);
  return Promise.race([new Promise<void>((resolve) => request.call(video, () => resolve())), sleep(REPAINT_WAIT_MS)]);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function lumaVariance(data: Uint8ClampedArray): number {
  let count = 0;
  let sum = 0;
  let sumSquares = 0;
  for (let i = 0; i + 2 < data.length; i += 16) {
    const luma = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
    sum += luma;
    sumSquares += luma * luma;
    count += 1;
  }
  if (!count) return 0;
  const mean = sum / count;
  return Math.max(0, sumSquares / count - mean * mean);
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", JPEG_QUALITY);
    } catch {
      resolve(null);
    }
  });
}

function isSecurityError(err: unknown): boolean {
  return err instanceof Error && err.name === "SecurityError";
}
