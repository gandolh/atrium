import {
  noteFolderListSchema,
  noteFolderSchema,
  noteListSchema,
  noteSchema,
  type Note,
  type NoteFolder,
  type NotePage,
  type NoteSummary,
} from "@ebook-reader/shared";
import { z } from "zod";
import { ApiError, apiFetch } from "../lib/api-client";

const noteChangedSchema = z.object({ error: z.literal("NOTE_CHANGED"), note: noteSchema });

export class NoteChangedError extends Error {
  readonly note: Note;

  constructor(note: Note) {
    super("The note on the server is not the one this save was made from");
    this.name = "NoteChangedError";
    this.note = note;
  }
}

export async function fetchNotes(): Promise<NoteSummary[]> {
  const res = await apiFetch("/notes");
  return noteListSchema.parse(await res.json());
}

export async function fetchNote(id: string): Promise<Note> {
  const res = await apiFetch(`/notes/${id}`);
  return noteSchema.parse(await res.json());
}

export async function createNote(title?: string): Promise<Note> {
  const res = await apiFetch("/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(title ? { title } : {}),
  });
  return noteSchema.parse(await res.json());
}

export async function updateNote(
  id: string,
  fields: { title?: string; pages?: NotePage[] },
  madeFrom: string,
): Promise<Note> {
  try {
    const res = await apiFetch(`/notes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "If-Match": `"${madeFrom}"` },
      body: JSON.stringify(fields),
    });
    return noteSchema.parse(await res.json());
  } catch (error) {
    const refusal = error instanceof ApiError && error.status === 412 ? noteChangedSchema.safeParse(error.body) : null;
    throw refusal?.success ? new NoteChangedError(refusal.data.note) : error;
  }
}

export async function deleteNote(id: string): Promise<void> {
  await apiFetch(`/notes/${id}`, { method: "DELETE" });
}

export async function fetchNotePdf(id: string): Promise<Blob> {
  const res = await apiFetch(`/notes/${id}/export.pdf`);
  return res.blob();
}

export async function fetchNoteFolders(): Promise<NoteFolder[]> {
  const res = await apiFetch("/note-folders");
  return noteFolderListSchema.parse(await res.json());
}

export async function createNoteFolder(name: string, parentId: string | null = null): Promise<NoteFolder> {
  const res = await apiFetch("/note-folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parentId }),
  });
  return noteFolderSchema.parse(await res.json());
}

export async function updateNoteFolder(
  id: string,
  fields: { name?: string; parentId?: string | null },
): Promise<NoteFolder> {
  const res = await apiFetch(`/note-folders/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  return noteFolderSchema.parse(await res.json());
}

export async function deleteNoteFolder(id: string): Promise<void> {
  await apiFetch(`/note-folders/${id}`, { method: "DELETE" });
}

export async function moveNote(id: string, folderId: string | null): Promise<Note> {
  const res = await apiFetch(`/notes/${id}/folder`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folderId }),
  });
  return noteSchema.parse(await res.json());
}
