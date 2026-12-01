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
import { apiFetch } from "../lib/api-client";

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

export async function updateNote(id: string, fields: { title?: string; pages?: NotePage[] }): Promise<Note> {
  const res = await apiFetch(`/notes/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  return noteSchema.parse(await res.json());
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
