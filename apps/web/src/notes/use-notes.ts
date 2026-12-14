import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Note, NotePage, NoteSummary } from "@ebook-reader/shared";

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

export function useNoteAutosave(id: string, openedAt: string | null = null) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  const [status, setStatus] = useState<NoteSaveStatus>("saved");
  const [saving, setSaving] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const confirmedAt = savedAt ?? openedAt;

  const draftRef = useRef<NoteDraft | null>(null);
  const versionRef = useRef(0);
  const ackedRef = useRef(0);
  const tailRef = useRef<Promise<void>>(Promise.resolve());
  const queuedRef = useRef<Promise<Note | null> | null>(null);
  const ctxRef = useRef({ id, qc, profileId });
  useEffect(() => {
    ctxRef.current = { id, qc, profileId };
  }, [id, qc, profileId]);

  const track = useCallback((draft: NoteDraft) => {
    draftRef.current = draft;
  }, []);

  const markDirty = useCallback(() => {
    versionRef.current += 1;
    setDirty(true);
  }, []);

  const isDirty = useCallback(() => versionRef.current !== ackedRef.current, []);

  const save = useCallback((options?: { force?: boolean }): Promise<Note | null> => {
    const force = options?.force === true;
    if (queuedRef.current && !force) return queuedRef.current;
    const run = tailRef.current.then(async () => {
      if (queuedRef.current === run) queuedRef.current = null;
      const draft = draftRef.current;
      const version = versionRef.current;
      if (!draft || (!force && version === ackedRef.current)) return null;
      const { id: noteId, qc: client, profileId: pid } = ctxRef.current;
      setSaving((n) => n + 1);
      let saved: Note;
      try {
        saved = await updateNote(noteId, { title: draft.title.trim() || "Untitled note", pages: draft.pages });
      } catch (error) {
        setStatus(isTooLarge(error) ? "too-large" : "failing");
        throw error;
      } finally {
        setSaving((n) => n - 1);
      }
      ackedRef.current = Math.max(ackedRef.current, version);
      setStatus("saved");
      setSavedAt(saved.updatedAt);
      setDirty(versionRef.current !== ackedRef.current);
      client.setQueryData(noteKey(pid, noteId), saved);
      void client.invalidateQueries({ queryKey: notesKey(pid) });
      return saved;
    });
    queuedRef.current = run;
    tailRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  useEffect(() => {
    if (status !== "failing") return;
    const timer = setInterval(() => {
      if (versionRef.current !== ackedRef.current) save().catch(() => undefined);
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [status, save]);

  return { status, saving: saving > 0, dirty, savedAt: confirmedAt, track, markDirty, isDirty, save };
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
