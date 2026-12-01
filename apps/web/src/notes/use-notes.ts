import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NotePage, NoteSummary } from "@ebook-reader/shared";

import { ApiError } from "../lib/api-client";
import { useActiveProfileId } from "../lib/auth";
import {
  createNote,
  createNoteFolder,
  deleteNote,
  deleteNoteFolder,
  fetchNote,
  fetchNoteFolders,
  fetchNotes,
  moveNote,
  updateNote,
  updateNoteFolder,
} from "./notes-api";

const notesKey = (profileId: string | null) => ["notes", profileId] as const;
const noteKey = (profileId: string | null, id: string | undefined) => ["note", profileId, id] as const;

export function useNotesList() {
  const profileId = useActiveProfileId();
  return useQuery({ queryKey: notesKey(profileId), queryFn: fetchNotes });
}

export function useNote(id: string | undefined) {
  const profileId = useActiveProfileId();
  return useQuery({
    queryKey: noteKey(profileId, id),
    queryFn: () => fetchNote(id as string),
    enabled: Boolean(id),
  });
}

export function useCreateNote() {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    mutationFn: (title?: string) => createNote(title),
    onSuccess: () => void qc.invalidateQueries({ queryKey: notesKey(profileId) }),
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return useMutation({
    mutationFn: (note: NoteSummary) => deleteNote(note.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: notesKey(profileId) }),
  });
}

export type NoteSaveStatus = "saved" | "failing" | "too-large";

export interface NoteDraft {
  title: string;
  pages: NotePage[];
}

const RETRY_MS = 10_000;

function isTooLarge(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 413 &&
    (error.body as { error?: unknown } | undefined)?.error === "NOTE_TOO_LARGE"
  );
}

export function useNoteAutosave(id: string) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  const [status, setStatus] = useState<NoteSaveStatus>("saved");

  const draftRef = useRef<NoteDraft | null>(null);
  const versionRef = useRef(0);
  const ackedRef = useRef(0);
  const tailRef = useRef<Promise<void>>(Promise.resolve());
  const queuedRef = useRef<Promise<void> | null>(null);
  const ctxRef = useRef({ id, qc, profileId });
  ctxRef.current = { id, qc, profileId };

  const track = useCallback((draft: NoteDraft) => {
    draftRef.current = draft;
  }, []);

  const markDirty = useCallback(() => {
    versionRef.current += 1;
  }, []);

  const isDirty = useCallback(() => versionRef.current !== ackedRef.current, []);

  const save = useCallback((): Promise<void> => {
    if (queuedRef.current) return queuedRef.current;
    const run = tailRef.current.then(async () => {
      queuedRef.current = null;
      const draft = draftRef.current;
      const version = versionRef.current;
      if (!draft || version === ackedRef.current) return;
      const { id: noteId, qc: client, profileId: pid } = ctxRef.current;
      try {
        await updateNote(noteId, { title: draft.title.trim() || "Untitled note", pages: draft.pages });
      } catch (error) {
        setStatus(isTooLarge(error) ? "too-large" : "failing");
        throw error;
      }
      ackedRef.current = version;
      setStatus("saved");
      void client.invalidateQueries({ queryKey: notesKey(pid) });
    });
    queuedRef.current = run;
    tailRef.current = run.catch(() => undefined);
    return run;
  }, []);

  useEffect(() => {
    if (status !== "failing") return;
    const timer = setInterval(() => {
      if (versionRef.current !== ackedRef.current) save().catch(() => undefined);
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [status, save]);

  return { status, track, markDirty, isDirty, save };
}

const foldersKey = (profileId: string | null) => ["note-folders", profileId] as const;

export function useNoteFolders() {
  const profileId = useActiveProfileId();
  return useQuery({ queryKey: foldersKey(profileId), queryFn: fetchNoteFolders });
}

function useInvalidateTree() {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  return () => {
    void qc.invalidateQueries({ queryKey: foldersKey(profileId) });
    void qc.invalidateQueries({ queryKey: notesKey(profileId) });
  };
}

export function useCreateFolder() {
  const invalidate = useInvalidateTree();
  return useMutation({
    mutationFn: (vars: { name: string; parentId: string | null }) => createNoteFolder(vars.name, vars.parentId),
    onSuccess: invalidate,
  });
}

export function useUpdateFolder() {
  const invalidate = useInvalidateTree();
  return useMutation({
    mutationFn: (vars: { id: string; name?: string; parentId?: string | null }) =>
      updateNoteFolder(vars.id, { name: vars.name, parentId: vars.parentId }),
    onSuccess: invalidate,
  });
}

export function useDeleteFolder() {
  const invalidate = useInvalidateTree();
  return useMutation({
    mutationFn: (id: string) => deleteNoteFolder(id),
    onSuccess: invalidate,
  });
}

export function useMoveNote() {
  const invalidate = useInvalidateTree();
  return useMutation({
    mutationFn: (vars: { id: string; folderId: string | null }) => moveNote(vars.id, vars.folderId),
    onSuccess: invalidate,
  });
}
