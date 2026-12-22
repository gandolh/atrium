import { notePageSchema, type NotePage } from "@ebook-reader/shared";

export interface NoteDraft {
  title: string;
  pages: NotePage[];
}

export function storedTitle(title: string): string {
  return title.trim() || "Untitled note";
}

function asStored(page: NotePage): string {
  const parsed = notePageSchema.safeParse(page);
  return JSON.stringify(parsed.success ? parsed.data : page);
}

function samePage(a: NotePage, b: NotePage | undefined): boolean {
  if (!b || a.strokes.length !== b.strokes.length || a.texts.length !== b.texts.length) return false;
  return asStored(a) === asStored(b);
}

export function sameNote(a: NoteDraft, b: NoteDraft): boolean {
  return (
    storedTitle(a.title) === storedTitle(b.title) &&
    a.pages.length === b.pages.length &&
    a.pages.every((page, i) => samePage(page, b.pages[i]))
  );
}
