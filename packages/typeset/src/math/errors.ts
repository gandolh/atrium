import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import { error, unsupported } from "../diagnostics.ts";
import { KNOWN_UNSUPPORTED_COMMANDS, KNOWN_UNSUPPORTED_ENVIRONMENTS } from "./subset.ts";

const UNDEFINED_COMMAND = /^Undefined control sequence (\\\S+)/;
const UNKNOWN_ENVIRONMENT = /^Unknown environment '([^']*)'/;

const RETRY_MESSAGE = /MathJax retry/;

export function classifyTexError(message: string, at: SourceRef): Diagnostic {
  const command = UNDEFINED_COMMAND.exec(message);
  if (command !== null) {
    const name = command[1] ?? "";
    const declined = KNOWN_UNSUPPORTED_COMMANDS.get(name);
    if (declined !== undefined) return unsupported(at, name, declined);
    return error(
      "undefined-command",
      at,
      `${name} is not defined — no such math command, and nothing defined it`,
      name,
    );
  }

  const environment = UNKNOWN_ENVIRONMENT.exec(message);
  if (environment !== null) {
    const name = environment[1] ?? "";
    const declined = KNOWN_UNSUPPORTED_ENVIRONMENTS.get(name);
    if (declined !== undefined) return unsupported(at, name, declined);
    return error(
      "undefined-environment",
      at,
      `the math environment ${name} is not defined — no such environment, and nothing defined it`,
      name,
    );
  }

  if (RETRY_MESSAGE.test(message)) {
    return unsupported(
      at,
      "math",
      "this construct asked MathJax to load another component, which the engine does not allow (D38: no I/O a document can steer)",
    );
  }

  return error("syntax", at, `math could not be read: ${message}`);
}

const MERROR_MESSAGE = /<merror\b[^>]*\bdata-mjx-error\s*=\s*"([^"]*)"/g;

export function findMathmlErrors(mathml: string): string[] {
  const messages: string[] = [];
  MERROR_MESSAGE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MERROR_MESSAGE.exec(mathml)) !== null) {
    messages.push(
      (match[1] ?? "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&"),
    );
  }
  return messages;
}
