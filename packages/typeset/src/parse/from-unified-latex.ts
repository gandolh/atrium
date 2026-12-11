import type * as Ast from "@unified-latex/unified-latex-types";
import { error } from "../diagnostics.ts";
import type { Diagnostic, SourceRef } from "../diagnostics.ts";
import type { Argument, LatexNode, SourceSpan } from "./ast.ts";

const ESCAPED_CHARS = new Set(["%", "&", "_", "#", "$", "{", "}"]);

function environmentName(raw: string | { content: string }): string {
  if (typeof raw === "string") return raw;
  if (typeof raw.content === "string") return raw.content;
  return "[unknown-environment-name]";
}

function isControlWord(raw: Ast.Node): boolean {
  if (raw.type !== "macro" || !/^[A-Za-z]+$/.test(raw.content)) return false;
  const args = raw.args;
  return !args || args.every((a) => a.content.length === 0);
}

function toRef(pos: { line: number; column: number }, file: string): SourceRef {
  return { file, line: pos.line, column: pos.column };
}

function findNextKnownStart(rawNodes: readonly Ast.Node[], from: number, file: string): SourceRef | null {
  for (let i = from; i < rawNodes.length; i++) {
    const pos = rawNodes[i]?.position;
    if (pos) return toRef(pos.start, file);
  }
  return null;
}

function resolveSpan(
  raw: Ast.Node,
  file: string,
  cursor: SourceRef,
  rawNodes: readonly Ast.Node[],
  index: number,
): SourceSpan {
  const pos = raw.position;
  if (pos) return { start: toRef(pos.start, file), end: toRef(pos.end, file) };
  const nextStart = findNextKnownStart(rawNodes, index + 1, file);
  return { start: cursor, end: nextStart ?? cursor };
}

function envNameFollowing(rawNodes: readonly Ast.Node[], index: number): string | null {
  let i = index + 1;
  if (rawNodes[i]?.type === "whitespace") i++;
  const next = rawNodes[i];
  if (next && next.type === "group" && next.content.length === 1) {
    const only = next.content[0];
    if (only && only.type === "string") return only.content;
  }
  return null;
}

function checkMalformed(
  raw: Ast.Node,
  rawNodes: readonly Ast.Node[],
  index: number,
  file: string,
  diagnostics: Diagnostic[],
): void {
  if (raw.type === "macro" && (raw.content === "begin" || raw.content === "end")) {
    const ref = raw.position ? toRef(raw.position.start, file) : { file, line: 0 };
    const name = envNameFollowing(rawNodes, index);
    const label = name ? `\\${raw.content}{${name}}` : `\\${raw.content}`;
    const message =
      raw.content === "begin"
        ? `unclosed environment${name ? ` \`${name}\`` : ""} — no matching \\end${name ? `{${name}}` : ""}`
        : `\\end${name ? `{${name}}` : ""} has no matching \\begin${name ? `{${name}}` : ""}`;
    diagnostics.push(error("syntax", ref, message, label));
    return;
  }
  if (raw.type === "string" && (raw.content === "{" || raw.content === "}")) {
    const ref = raw.position ? toRef(raw.position.start, file) : { file, line: 0 };
    const message =
      raw.content === "{" ? "unmatched { — this group is never closed" : "unmatched } — no matching { was opened";
    diagnostics.push(error("syntax", ref, message, raw.content));
  }
}

function isEscapedChar(raw: Ast.Macro): boolean {
  return raw.escapeToken === undefined && !raw.args && raw.content.length === 1 && ESCAPED_CHARS.has(raw.content);
}

function rawText(raw: Ast.Node, source: string): string {
  if ("content" in raw && typeof raw.content === "string") return raw.content;
  const pos = raw.position;
  return pos ? source.slice(pos.start.offset, pos.end.offset) : "";
}

function mapArgs(
  rawArgs: readonly Ast.Argument[] | undefined,
  file: string,
  source: string,
  startCursor: SourceRef,
  diagnostics: Diagnostic[],
): { args: Argument[]; endCursor: SourceRef } {
  if (!rawArgs || rawArgs.length === 0) return { args: [], endCursor: startCursor };

  const args: Argument[] = [];
  let cursor = startCursor;
  for (const rawArg of rawArgs) {
    const bracket = rawArg.openMark === "{" ? "{" : rawArg.openMark === "[" ? "[" : null;
    if (rawArg.content.length === 0) {
      args.push({ bracket, content: [], loc: { start: cursor, end: cursor } });
      continue;
    }
    const { nodes, endCursor } = mapContentList(rawArg.content, file, source, cursor, diagnostics);
    args.push({ bracket, content: nodes, loc: { start: nodes[0]?.loc.start ?? cursor, end: endCursor } });
    cursor = endCursor;
  }
  return { args, endCursor: cursor };
}

function mapNode(
  raw: Ast.Node,
  file: string,
  source: string,
  span: SourceSpan,
  diagnostics: Diagnostic[],
): { node: LatexNode; consumedEnd: SourceRef } {
  switch (raw.type) {
    case "string":
      return { node: { type: "text", value: raw.content, loc: span }, consumedEnd: span.end };
    case "whitespace":
      return { node: { type: "whitespace", loc: span }, consumedEnd: span.end };
    case "parbreak":
      return { node: { type: "parbreak", loc: span }, consumedEnd: span.end };
    case "comment":
      return {
        node: { type: "comment", value: raw.content, sameLine: raw.sameline ?? false, loc: span },
        consumedEnd: span.end,
      };
    case "macro": {
      if (isEscapedChar(raw)) return { node: { type: "escaped", char: raw.content, loc: span }, consumedEnd: span.end };
      const { args, endCursor } = mapArgs(raw.args, file, source, span.end, diagnostics);
      return { node: { type: "command", name: raw.content, args, loc: span }, consumedEnd: endCursor };
    }
    case "environment":
    case "mathenv": {
      const { args, endCursor } = mapArgs(raw.args, file, source, span.start, diagnostics);
      const { nodes: body } = mapContentList(raw.content, file, source, endCursor, diagnostics);
      return {
        node: { type: "environment", name: environmentName(raw.env), args, body, loc: span },
        consumedEnd: span.end,
      };
    }
    case "group": {
      const { nodes: body } = mapContentList(raw.content, file, source, span.start, diagnostics);
      return { node: { type: "group", body, loc: span }, consumedEnd: span.end };
    }
    case "inlinemath":
    case "displaymath": {
      const { nodes: body } = mapContentList(raw.content, file, source, span.start, diagnostics);
      return {
        node: { type: "math", display: raw.type === "displaymath", body, loc: span },
        consumedEnd: span.end,
      };
    }
    default:
      return {
        node: { type: "unknown", originalType: raw.type, raw: rawText(raw, source), loc: span },
        consumedEnd: span.end,
      };
  }
}

/**
 * Maps one `@unified-latex` content list (a root's, an environment's, a
 * group's, an argument's, ...) to ours, threading the position-recovery
 * cursor through it. `initialCursor` seeds the span of a position-less first
 * element; every other node determines the next element's seed from how far
 * it actually consumed the source (see `mapNode`'s doc comment on
 * `consumedEnd`), not merely its own `loc.end`.
 */
export function mapContentList(
  rawNodes: readonly Ast.Node[],
  file: string,
  source: string,
  initialCursor: SourceRef,
  diagnostics: Diagnostic[],
): { nodes: LatexNode[]; endCursor: SourceRef } {
  const out: LatexNode[] = [];
  let cursor = initialCursor;
  for (let i = 0; i < rawNodes.length; i++) {
    const raw = rawNodes[i];
    if (raw === undefined) continue;
    const span = resolveSpan(raw, file, cursor, rawNodes, i);
    checkMalformed(raw, rawNodes, i, file, diagnostics);
    const { node, consumedEnd } = mapNode(raw, file, source, span, diagnostics);
    out.push(node);
    cursor = consumedEnd;

    if (isControlWord(raw)) {
      const next = rawNodes[i + 1];
      if (next && next.type === "whitespace") {
        cursor = resolveSpan(next, file, cursor, rawNodes, i + 1).end;
        i++;
      }
    }
  }
  return { nodes: out, endCursor: cursor };
}
