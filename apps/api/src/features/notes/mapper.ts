import { notePageSchema, type Note, type NoteFolder, type NotePage, type NoteSummary } from "@ebook-reader/shared";
import type { NoteFolderRow } from "./folders-store.js";
import type { NoteRow, NoteSummaryRow } from "./store.js";

export const BLANK_PAGE: NotePage = { strokes: [], texts: [], template: "blank", orientation: "portrait" };

function parsePages(data: string): NotePage[] {
  try {
    const parsed = JSON.parse(data);
    return Array.isArray(parsed)
      ? parsed.map((page: unknown) => {
          const decoded = notePageSchema.safeParse(page);
          return decoded.success ? decoded.data : (page as NotePage);
        })
      : [];
  } catch {
    return [];
  }
}

export function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    pages: parsePages(row.data),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toSummary(row: NoteSummaryRow): NoteSummary {
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updated_at,
    pageCount: Number(row.page_count),
    folderId: row.folder_id,
  };
}

export function toFolder(row: NoteFolderRow): NoteFolder {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
    createdAt: row.created_at,
  };
}
