import { NOTE_TOOLS, type NotePage, type NoteTool } from "@ebook-reader/shared";

export type NoteKitTool = NoteTool | "eraser" | "text";

const INK_TOOLS = new Set<string>(NOTE_TOOLS);
export function isInkTool(tool: NoteKitTool): tool is NoteTool {
  return INK_TOOLS.has(tool);
}

export const INKS = [
  { name: "Ink", token: "--note-ink-default" },
  { name: "Blue", token: "--note-ink-blue" },
  { name: "Red", token: "--note-ink-red" },
  { name: "Green", token: "--note-ink-green" },
  { name: "Amber", token: "--note-ink-amber" },
] as const;
export const THICKNESS = [0.004, 0.007, 0.012] as const;

export const BLANK_PAGE: NotePage = { strokes: [], texts: [], template: "blank", orientation: "portrait" };
