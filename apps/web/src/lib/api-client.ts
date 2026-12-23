export const API_BASE_URL: string = import.meta.env.VITE_API_URL;

export function apiUrl(path: string): URL {
  return new URL(API_BASE_URL.replace(/\/+$/, "") + path);
}

export class ApiError extends Error {
  readonly status: number;
  readonly body?: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/** What the server wrote for a person to read. A code, or the web framework's own message, is not that. */
export function serverSentence(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const body = error.body as { error?: unknown; message?: unknown; statusCode?: unknown } | null | undefined;
  if (!body || body.statusCode !== undefined) return null;
  const sentence = [body.message, body.error].find((text) => typeof text === "string" && text.trim().includes(" "));
  return typeof sentence === "string" ? sentence : null;
}

let onUnauthorized: (() => void) | null = null;
let onForbidden: (() => void) | null = null;

export function setOnUnauthorized(handler: () => void): void {
  onUnauthorized = handler;
}

export function setOnForbidden(handler: () => void): void {
  onForbidden = handler;
}

let beforeOthers: (() => Promise<void>) | null = null;

export function setBeforeOthers(step: (() => Promise<void>) | null): void {
  beforeOthers = step;
}

export async function apiFetch(
  path: string,
  init?: RequestInit,
  options?: { skipAuthRedirect?: boolean; goesFirst?: boolean },
): Promise<Response> {
  if (beforeOthers && !options?.goesFirst) await beforeOthers();
  const url = apiUrl(path);
  const headers = new Headers(init?.headers);

  const response = await fetch(url, { ...init, headers, credentials: "include" });

  if (!response.ok) {
    if (response.status === 401 && !options?.skipAuthRedirect) {
      onUnauthorized?.();
    }
    if (response.status === 403) {
      onForbidden?.();
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    throw new ApiError(`Request to ${path} failed: ${response.status} ${response.statusText}`, response.status, body);
  }

  return response;
}
