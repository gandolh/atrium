import { useCallback, useEffect, useRef, useState } from "react";
import { hashKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Note, NoteSummary } from "@ebook-reader/shared";

import { ApiError } from "../lib/api-client";
import { useActiveProfileId, useAuthStore } from "../lib/auth";
import {
  createNote,
  createNoteFolder,
  deleteNote,
  deleteNoteFolder,
  fetchNote,
  fetchNoteFolders,
  fetchNotes,
  moveNote,
  NoteChangedError,
  updateNote,
  updateNoteFolder,
} from "./notes-api";
import { sameNote, storedTitle, type NoteDraft } from "./same-note";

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

export function useNoteNews(id: string, onNews: (note: Note) => void) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  useEffect(() => {
    const key = noteKey(profileId, id);
    const hash = hashKey(key);
    return qc.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.query.queryHash !== hash) return;
      const note = qc.getQueryData<Note>(key);
      if (note) onNews(note);
    });
  }, [qc, profileId, id, onNews]);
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

export type NoteSaveStatus = "saved" | "failing" | "too-large" | "changed";

const RETRY_MS = 10_000;

function isTooLarge(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 413 &&
    (error.body as { error?: unknown } | undefined)?.error === "NOTE_TOO_LARGE"
  );
}

export function useNoteAutosave(id: string, opened: Note | null) {
  const qc = useQueryClient();
  const profileId = useActiveProfileId();
  const [status, setStatus] = useState<NoteSaveStatus>("saved");
  const [saving, setSaving] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const confirmedAt = savedAt ?? opened?.updatedAt ?? null;

  const madeFromRef = useRef<Note | null>(null);
  useEffect(() => {
    madeFromRef.current ??= opened;
  }, [opened]);
  const unansweredRef = useRef<NoteDraft[]>([]);
  const sendingRef = useRef(false);
  const theirsRef = useRef<Note | null>(null);
  const [theirs, setTheirsState] = useState<Note | null>(null);
  const setTheirs = useCallback((note: Note | null) => {
    theirsRef.current = note;
    setTheirsState(note);
  }, []);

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

  // Nothing is sent once another profile is active: the server would look for the note among that one's.
  const save = useCallback(
    (options?: { force?: boolean }): Promise<Note | null> => {
      const force = options?.force === true;
      if (queuedRef.current && !force) return queuedRef.current;
      const run = tailRef.current.then(async () => {
        if (queuedRef.current === run) queuedRef.current = null;
        for (;;) {
          const draft = draftRef.current;
          const madeFrom = madeFromRef.current;
          const version = versionRef.current;
          if (!draft || !madeFrom || (!force && version === ackedRef.current)) return null;
          if (theirsRef.current) throw new NoteChangedError(theirsRef.current);
          const { id: noteId, qc: client, profileId: pid } = ctxRef.current;
          if (useAuthStore.getState().activeProfileId !== pid) return null;
          const sent: NoteDraft = { title: storedTitle(draft.title), pages: draft.pages };
          sendingRef.current = true;
          setSaving((n) => n + 1);
          let saved: Note;
          try {
            saved = await updateNote(noteId, sent, madeFrom.updatedAt);
          } catch (error) {
            if (!(error instanceof NoteChangedError)) {
              const last = unansweredRef.current.at(-1);
              if (last?.title !== sent.title || last.pages !== sent.pages) unansweredRef.current.push(sent);
              setStatus(isTooLarge(error) ? "too-large" : "failing");
              throw error;
            }
            const onServer = error.note;
            const own = [madeFrom, sent, ...unansweredRef.current].some((text) => sameNote(text, onServer));
            if (own && onServer.updatedAt !== madeFrom.updatedAt) {
              madeFromRef.current = onServer;
              continue;
            }
            if (versionRef.current === ackedRef.current) {
              client.setQueryData(noteKey(pid, noteId), onServer);
              return null;
            }
            setTheirs(onServer);
            setStatus("changed");
            throw error;
          } finally {
            sendingRef.current = false;
            setSaving((n) => n - 1);
          }
          madeFromRef.current = saved;
          unansweredRef.current = [];
          ackedRef.current = Math.max(ackedRef.current, version);
          setStatus("saved");
          setSavedAt(saved.updatedAt);
          setDirty(versionRef.current !== ackedRef.current);
          client.setQueryData<Note>(noteKey(pid, noteId), (known) =>
            known && known.updatedAt > saved.updatedAt ? known : saved,
          );
          void client.invalidateQueries({ queryKey: notesKey(pid) });
          return saved;
        }
      });
      queuedRef.current = run;
      tailRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [setTheirs],
  );

  const canTake = useCallback(
    (note: Note) =>
      madeFromRef.current !== null &&
      note.updatedAt > madeFromRef.current.updatedAt &&
      versionRef.current === ackedRef.current &&
      !sendingRef.current &&
      !theirsRef.current,
    [],
  );

  const startFrom = useCallback(
    (note: Note) => {
      madeFromRef.current = note;
      unansweredRef.current = [];
      ackedRef.current = versionRef.current;
      setTheirs(null);
      setStatus("saved");
      setSavedAt(note.updatedAt);
      setDirty(false);
    },
    [setTheirs],
  );

  const saveOverTheirs = useCallback(() => {
    if (!theirsRef.current) return;
    madeFromRef.current = theirsRef.current;
    setTheirs(null);
    setStatus("failing");
  }, [setTheirs]);

  const isStored = useCallback(
    (text: NoteDraft) => madeFromRef.current !== null && sameNote(text, madeFromRef.current),
    [],
  );

  useEffect(() => {
    if (status !== "failing") return;
    const timer = setInterval(() => {
      if (versionRef.current !== ackedRef.current) save().catch(() => undefined);
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [status, save]);

  return {
    status,
    saving: saving > 0,
    dirty,
    savedAt: confirmedAt,
    theirs,
    track,
    markDirty,
    isDirty,
    save,
    canTake,
    startFrom,
    saveOverTheirs,
    isStored,
  };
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
    meta: { handlesError: true },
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
