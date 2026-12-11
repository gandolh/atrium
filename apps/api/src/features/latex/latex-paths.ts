import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, join, normalize, resolve, sep } from "node:path";
import { projectDirFor } from "../../lib/paths.js";

export type ConfinementReason =
  | "empty"
  | "nul-byte"
  | "backslash"
  | "absolute"
  | "traversal"
  | "too-long"
  | "escapes-root"
  | "dangling-symlink"
  | "bad-project-id"
  | "unresolvable";

export type ConfinedPath =
  | {
      ok: true;
      relativePath: string;
      absolutePath: string;
    }
  | { ok: false; reason: ConfinementReason; message: string };

const MAX_PATH_LENGTH = 1024;
const MAX_SEGMENT_LENGTH = 255;

function reject(reason: ConfinementReason, message: string): ConfinedPath {
  return { ok: false, reason, message };
}

function normalizeRelative(untrustedPath: string): ConfinedPath | string {
  if (untrustedPath.includes("\0")) {
    return reject("nul-byte", "Path contains a NUL byte.");
  }
  const trimmed = untrustedPath.trim();
  if (trimmed === "") {
    return reject("empty", "Path is empty.");
  }
  if (trimmed.length > MAX_PATH_LENGTH) {
    return reject("too-long", `Path is longer than ${MAX_PATH_LENGTH} characters.`);
  }
  if (trimmed.includes("\\")) {
    return reject("backslash", "Path contains a backslash. Use forward slashes; project paths are POSIX-style.");
  }
  if (/^[A-Za-z]:\//.test(trimmed)) {
    return reject("absolute", "Path is absolute. Project paths must be relative.");
  }
  if (isAbsolute(trimmed)) {
    return reject("absolute", "Path is absolute. Project paths must be relative.");
  }

  const normalized = normalize(trimmed).replace(/\/+$/, "");
  if (normalized === "" || normalized === ".") {
    return reject("empty", "Path resolves to the project root, not a file.");
  }
  if (normalized === ".." || normalized.startsWith(`..${sep}`)) {
    return reject("traversal", "Path escapes the project directory. `..` segments are not allowed.");
  }
  const segments = normalized.split(sep);
  if (segments.includes("..")) {
    return reject("traversal", "Path escapes the project directory. `..` segments are not allowed.");
  }
  if (segments.some((s) => s.length > MAX_SEGMENT_LENGTH)) {
    return reject("too-long", `A path segment exceeds ${MAX_SEGMENT_LENGTH} characters.`);
  }
  return normalized;
}

function isStrictlyInside(root: string, candidate: string): boolean {
  return candidate.startsWith(root.endsWith(sep) ? root : root + sep);
}

async function realpathOfExistingPrefix(dir: string): Promise<string> {
  const missing: string[] = [];
  let cursor = resolve(dir);
  for (;;) {
    try {
      return join(await realpath(cursor), ...missing);
    } catch {
      const parent = resolve(cursor, "..");
      if (parent === cursor) return join(cursor, ...missing);
      missing.unshift(cursor.slice(parent.length).replace(/^[/\\]/, ""));
      cursor = parent;
    }
  }
}

export async function confinePathUnder(rootDir: string, untrustedPath: string): Promise<ConfinedPath> {
  const lexical = normalizeRelative(untrustedPath);
  if (typeof lexical !== "string") return lexical;

  const rootReal = await realpathOfExistingPrefix(rootDir);
  const segments = lexical.split(sep);

  let cursor = rootReal;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (segment === undefined) break;
    const next = join(cursor, segment);
    let info;
    try {
      info = await lstat(next);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") {
        cursor = join(next, ...segments.slice(i + 1));
        break;
      }
      return reject("unresolvable", `Path could not be resolved (${code ?? "unknown"}).`);
    }

    if (info.isSymbolicLink()) {
      try {
        cursor = await realpath(next);
      } catch {
        return reject("dangling-symlink", "Path passes through a symlink whose target cannot be resolved.");
      }
    } else {
      cursor = next;
    }

    if (!isStrictlyInside(rootReal, cursor)) {
      return reject("escapes-root", "Path resolves outside the project directory (symlink or traversal).");
    }
  }

  if (!isStrictlyInside(rootReal, cursor)) {
    return reject("escapes-root", "Path resolves outside the project directory (symlink or traversal).");
  }

  return { ok: true, relativePath: lexical, absolutePath: cursor };
}

export async function confineProjectPath(projectId: string, untrustedPath: string): Promise<ConfinedPath> {
  let projectDir: string;
  try {
    projectDir = projectDirFor(projectId);
  } catch {
    return {
      ok: false,
      reason: "bad-project-id",
      message: "That project could not be found.",
    };
  }
  return confinePathUnder(projectDir, untrustedPath);
}
