import { randomUUID } from "node:crypto";
import { noteSchema, type Note, type NotePage } from "@ebook-reader/shared";
import {
  deleteNoteFolder,
  getNoteFolder,
  insertNoteFolder,
  listNoteFolders,
  reassignNotes,
  updateNoteFolder,
  type UpdateNoteFolderResult,
  type NoteFolderRow,
} from "./folders-store.js";
import { BLANK_PAGE, toNote } from "./mapper.js";
import {
  countNotes,
  deleteNote,
  getNote,
  insertNote,
  listNotes,
  setNoteFolder,
  updateNote,
  type NoteRow,
  type NoteSummaryRow,
} from "./store.js";
import { present } from "../../lib/present.js";

export type MoveNoteResult = { ok: true; note: NoteRow } | { ok: false; reason: "NOT_FOUND" };

export type SaveNoteResult =
  | { ok: true; note: NoteRow }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "NOTE_CHANGED"; note: NoteRow };

export type UpdateFolderResult = UpdateNoteFolderResult;

export async function listProfileNotes(profileId: string): Promise<NoteSummaryRow[]> {
  return listNotes(profileId);
}

export async function countProfileNotes(profileId: string): Promise<number> {
  return countNotes(profileId);
}

export async function reassignProfileNotes(fromProfileId: string, toProfileId: string): Promise<number> {
  return reassignNotes(fromProfileId, toProfileId);
}

export async function readNote(profileId: string, id: string): Promise<NoteRow | undefined> {
  return getNote(profileId, id);
}

export async function createNote(profileId: string, title?: string): Promise<NoteRow> {
  const now = new Date().toISOString();
  const row: NoteRow = {
    id: randomUUID(),
    profile_id: profileId,
    title: title?.trim() || "Untitled note",
    data: JSON.stringify([BLANK_PAGE]),
    created_at: now,
    updated_at: now,
    folder_id: null,
  };
  await insertNote(row);
  return row;
}

export async function saveNote(
  profileId: string,
  id: string,
  fields: { title?: string; pages?: NotePage[] },
  madeFrom?: string,
): Promise<SaveNoteResult> {
  const saved = await updateNote(
    profileId,
    id,
    {
      title: fields.title,
      data: fields.pages ? JSON.stringify(fields.pages) : undefined,
    },
    new Date().toISOString(),
    madeFrom,
  );
  if (saved) return { ok: true, note: saved };
  const current = await getNote(profileId, id);
  return current ? { ok: false, reason: "NOTE_CHANGED", note: current } : { ok: false, reason: "NOT_FOUND" };
}

export async function removeNote(profileId: string, id: string): Promise<boolean> {
  return deleteNote(profileId, id);
}

export async function moveNote(profileId: string, id: string, folderId: string | null): Promise<MoveNoteResult> {
  if (folderId !== null && !(await getNoteFolder(profileId, folderId))) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  if (!(await setNoteFolder(profileId, id, folderId))) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  return { ok: true, note: present(await getNote(profileId, id), "the note just written") };
}

export function canonicalNote(row: NoteRow): Note {
  return noteSchema.parse(toNote(row));
}

export async function listProfileFolders(profileId: string): Promise<NoteFolderRow[]> {
  return listNoteFolders(profileId);
}

export async function createFolder(
  profileId: string,
  fields: { name: string; parentId?: string | null },
): Promise<NoteFolderRow | undefined> {
  const parentId = fields.parentId ?? null;
  if (parentId !== null && !(await getNoteFolder(profileId, parentId))) return undefined;
  const row: NoteFolderRow = {
    id: randomUUID(),
    profile_id: profileId,
    parent_id: parentId,
    name: fields.name,
    created_at: new Date().toISOString(),
  };
  await insertNoteFolder(row);
  return row;
}

export async function updateFolder(
  profileId: string,
  id: string,
  fields: { name?: string; parentId?: string | null },
): Promise<UpdateFolderResult> {
  return updateNoteFolder(profileId, id, fields);
}

export async function removeFolder(profileId: string, id: string): Promise<boolean> {
  return deleteNoteFolder(profileId, id);
}
