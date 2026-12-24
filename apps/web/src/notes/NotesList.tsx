import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { NoteFolder, NoteSummary } from "@ebook-reader/shared";

import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { AppHeader } from "../components/AppHeader";
import { BUTTON, BUTTON_SOLID } from "../components/button-styles";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { elementsMarked, neighbourAfterRemoval } from "../lib/neighbour-after-removal";
import { PAGE_FRAME, PAGE_TITLE } from "../components/page-frame";
import { FolderPlusIcon, PlusIcon } from "../components/places";
import { useActiveProfileId } from "../lib/auth";
import { sayItFailed } from "../lib/query-client";
import {
  useCreateFolder,
  useCreateNote,
  useDeleteFolder,
  useDeleteNote,
  useMoveNote,
  useNoteFolders,
  useNotesList,
  useUpdateFolder,
} from "./use-notes";
import type { FolderOption } from "./MoveToDialog";
import { RowMenu } from "./RowMenu";

export function NotesList() {
  useApplyTheme();
  const navigate = useNavigate();
  const { data: notes, isLoading, isError, refetch } = useNotesList();
  const { data: folders } = useNoteFolders();
  const create = useCreateNote();
  const remove = useDeleteNote();
  const [asked, setAsked] = useState<NoteSummary | null>(null);
  const [asking, setAsking] = useState(false);
  const focusAfterAsking = useRef<HTMLElement | null>(null);
  const createFolder = useCreateFolder();
  const updateFolder = useUpdateFolder();
  const deleteFolder = useDeleteFolder();
  const moveNote = useMoveNote();

  const profileId = useActiveProfileId();
  const [collapsed, toggleCollapsed] = useCollapsedFolders(profileId);
  const [creatingUnder, setCreatingUnder] = useState<string | null | undefined>(undefined);
  const [dragging, setDragging] = useState<NoteSummary | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null | undefined>(undefined);
  const [status, setStatus] = useState("");
  const statusTimer = useRef<number | undefined>(undefined);

  const tree = useMemo(() => buildFolderTree(folders ?? [], notes ?? []), [folders, notes]);
  const rows = useMemo(() => flattenTree(tree, collapsed), [tree, collapsed]);
  const options = useMemo(() => folderOptions(tree), [tree]);

  const busy =
    createFolder.isPending ||
    updateFolder.isPending ||
    deleteFolder.isPending ||
    moveNote.isPending ||
    remove.isPending;

  useEffect(() => () => window.clearTimeout(statusTimer.current), []);

  function say(message: string) {
    setStatus(message);
    window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(""), 6000);
  }

  function placeNote(note: NoteSummary, folderId: string | null) {
    if (note.folderId === folderId) return;
    const target = folderId === null ? "Root" : (folders?.find((f) => f.id === folderId)?.name ?? "folder");
    moveNote.mutate(
      { id: note.id, folderId },
      { onSuccess: () => say(`Moved \u201c${note.title}\u201d to ${target}.`) },
    );
  }

  function askToDelete(note: NoteSummary) {
    focusAfterAsking.current = elementsMarked("data-note-open").find((el) => el.dataset.noteOpen === note.id) ?? null;
    setAsked(note);
    setAsking(true);
  }

  function confirmDelete() {
    if (!asked) return;
    const row = focusAfterAsking.current;
    if (row) focusAfterAsking.current = neighbourAfterRemoval(elementsMarked("data-note-open"), row);
    setAsking(false);
    remove.mutate(asked);
  }

  function endDrag() {
    setDragging(null);
    setDropTarget(undefined);
  }

  function openNote(id: string) {
    void navigate({ to: "/notes", search: { note: id } });
  }

  function newNote() {
    create.mutate(undefined, { onSuccess: (note) => openNote(note.id) });
  }

  function newFolder(name: string, parentId: string | null) {
    createFolder.mutate({ name, parentId }, { onSuccess: () => setCreatingUnder(undefined) });
  }

  const newFolderButton = (
    <button
      type="button"
      onClick={() => setCreatingUnder(null)}
      disabled={busy}
      className={`${BUTTON} max-[820px]:h-12`}
    >
      <FolderPlusIcon />
      New folder
    </button>
  );
  const newNoteButton = (
    <button type="button" onClick={newNote} disabled={create.isPending} className={`${BUTTON_SOLID} max-[820px]:h-12`}>
      <PlusIcon />
      {create.isPending ? "Creating…" : "New note"}
    </button>
  );

  const hasAnything = (notes?.length ?? 0) > 0 || (folders?.length ?? 0) > 0;

  return (
    <main className={`${PAGE_FRAME} gap-5 text-ink`}>
      <AppHeader />

      <section aria-label="Notes" className="flex flex-col gap-5 max-[820px]:gap-4">
        <div className="flex max-w-180 flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-tile border border-line bg-paper-raised px-5 py-4 shadow-l1">
          <h1 className={`${PAGE_TITLE} max-[820px]:basis-full`}>Notes</h1>
          <div className="flex items-center gap-3 max-[820px]:grid max-[820px]:w-full max-[820px]:grid-cols-2">
            {newFolderButton}
            {newNoteButton}
          </div>
        </div>

        {isLoading ? (
          <div
            className="flex max-w-180 flex-col divide-y divide-line overflow-hidden rounded-tile border border-line bg-paper-raised shadow-l1"
            aria-hidden
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <div className="h-10 w-10 shrink-0 rounded-cover bg-paper-container" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <div className="h-3.5 w-1/3 rounded-sm bg-paper-container" />
                  <div className="h-3 w-1/4 rounded-sm bg-paper-container" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            title="Couldn't load your notes"
            body="The server didn't answer. Try again in a moment."
            action={
              <button type="button" onClick={() => void refetch()} className={BUTTON}>
                Try again
              </button>
            }
          />
        ) : !hasAnything && creatingUnder === undefined ? (
          <EmptyState
            title="No notes yet"
            body="Create your first note to draw, sketch, and write, with a pen, highlighter, and text."
            action={
              <button type="button" onClick={newNote} className={BUTTON}>
                New note
              </button>
            }
          />
        ) : (
          <div className="flex max-w-180 flex-col divide-y divide-line overflow-hidden rounded-tile border border-line bg-paper-raised shadow-l1">
            {dragging && (
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDropTarget(null);
                }}
                onDragLeave={() => setDropTarget(undefined)}
                onDrop={(event) => {
                  event.preventDefault();
                  const note = dragging;
                  endDrag();
                  placeNote(note, null);
                }}
                className={`px-4 py-3 text-center font-ui text-ui font-medium transition-colors ${
                  dropTarget === null
                    ? "bg-paper-low text-ink outline-2 -outline-offset-2 outline-accent"
                    : "text-ink-variant"
                }`}
              >
                Move to Root
              </div>
            )}
            {creatingUnder === null && (
              <NameInput
                label="New folder name"
                initial=""
                confirmLabel="Create"
                busy={createFolder.isPending}
                onCancel={() => setCreatingUnder(undefined)}
                onSubmit={(name) => newFolder(name, null)}
              />
            )}

            {rows.map((row) =>
              row.kind === "folder" ? (
                <FolderRow
                  key={`f:${row.folder.id}`}
                  folder={row.folder}
                  depth={row.depth}
                  noteCount={row.noteCount}
                  folderCount={row.folderCount}
                  open={!collapsed.has(row.folder.id)}
                  busy={busy}
                  options={options}
                  dropping={dropTarget === row.folder.id}
                  canDrop={dragging !== null}
                  onDragTarget={(over) => setDropTarget(over ? row.folder.id : undefined)}
                  onDropNote={() => {
                    const note = dragging;
                    endDrag();
                    if (note) placeNote(note, row.folder.id);
                  }}
                  creatingHere={creatingUnder === row.folder.id}
                  onToggle={() => toggleCollapsed(row.folder.id)}
                  onStartCreate={() => setCreatingUnder(row.folder.id)}
                  onCancelCreate={() => setCreatingUnder(undefined)}
                  onCreate={(name) => newFolder(name, row.folder.id)}
                  onRename={(name, onSuccess) => updateFolder.mutate({ id: row.folder.id, name }, { onSuccess })}
                  onMove={(parentId) => updateFolder.mutate({ id: row.folder.id, parentId })}
                  onDelete={() =>
                    deleteFolder.mutate(row.folder.id, {
                      onSuccess: () => say(`Deleted \u201c${row.folder.name}\u201d.`),
                      // A folder with notes in it has its question open, which shows the error.
                      onError: (error) => row.noteCount === 0 && sayItFailed(error),
                    })
                  }
                  deleteError={
                    deleteFolder.isError && deleteFolder.variables === row.folder.id
                      ? "Couldn\u2019t delete the folder. Try again."
                      : null
                  }
                />
              ) : (
                <NoteRow
                  key={`n:${row.note.id}`}
                  note={row.note}
                  depth={row.depth}
                  busy={busy}
                  options={options}
                  onOpen={() => openNote(row.note.id)}
                  onMove={(folderId) => placeNote(row.note, folderId)}
                  onDragStart={() => setDragging(row.note)}
                  onDragEnd={endDrag}
                  onDelete={() => askToDelete(row.note)}
                />
              ),
            )}

            {rows.length === 0 && (
              <p className="px-4 py-6 text-center font-ui text-micro text-ink-variant">Nothing here yet.</p>
            )}
          </div>
        )}
        <p role="status" aria-live="polite" className="max-w-180 font-ui text-ui text-ink-variant empty:hidden">
          {status}
        </p>
      </section>
      <ConfirmDialog
        open={asking}
        title={`Delete \u201c${asked?.title ?? ""}\u201d?`}
        confirmLabel="Delete"
        danger
        finalFocus={focusAfterAsking}
        onCancel={() => setAsking(false)}
        onConfirm={confirmDelete}
      >
        This can&rsquo;t be undone.
      </ConfirmDialog>
    </main>
  );
}

interface FolderNode {
  folder: NoteFolder;
  children: FolderNode[];
  notes: NoteSummary[];
  noteCount: number;
  folderCount: number;
}

interface Tree {
  roots: FolderNode[];
  rootNotes: NoteSummary[];
}

const MAX_DEPTH = 64;

function buildFolderTree(folders: NoteFolder[], notes: NoteSummary[]): Tree {
  const known = new Set(folders.map((f) => f.id));
  const childrenOf = new Map<string | null, NoteFolder[]>();
  for (const folder of folders) {
    const parent = folder.parentId !== null && known.has(folder.parentId) ? folder.parentId : null;
    const bucket = childrenOf.get(parent);
    if (bucket) bucket.push(folder);
    else childrenOf.set(parent, [folder]);
  }

  const notesOf = new Map<string | null, NoteSummary[]>();
  for (const note of notes) {
    const key = note.folderId !== null && known.has(note.folderId) ? note.folderId : null;
    const bucket = notesOf.get(key);
    if (bucket) bucket.push(note);
    else notesOf.set(key, [note]);
  }

  function build(parentId: string | null, depth: number, seen: ReadonlySet<string>): FolderNode[] {
    if (depth >= MAX_DEPTH) return [];
    return (childrenOf.get(parentId) ?? [])
      .filter((folder) => !seen.has(folder.id))
      .map((folder) => {
        const children = build(folder.id, depth + 1, new Set(seen).add(folder.id));
        const own = notesOf.get(folder.id) ?? [];
        return {
          folder,
          children,
          notes: own,
          noteCount: own.length + children.reduce((sum, c) => sum + c.noteCount, 0),
          folderCount: children.reduce((sum, c) => sum + 1 + c.folderCount, 0),
        };
      });
  }

  return { roots: build(null, 0, new Set()), rootNotes: notesOf.get(null) ?? [] };
}

type Row =
  | { kind: "folder"; depth: number; folder: NoteFolder; noteCount: number; folderCount: number }
  | { kind: "note"; depth: number; note: NoteSummary };

function flattenTree(tree: Tree, collapsed: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  const walk = (nodes: FolderNode[], depth: number) => {
    for (const node of nodes) {
      rows.push({
        kind: "folder",
        depth,
        folder: node.folder,
        noteCount: node.noteCount,
        folderCount: node.folderCount,
      });
      if (collapsed.has(node.folder.id)) continue;
      walk(node.children, depth + 1);
      for (const note of node.notes) rows.push({ kind: "note", depth: depth + 1, note });
    }
  };
  walk(tree.roots, 0);
  for (const note of tree.rootNotes) rows.push({ kind: "note", depth: 0, note });
  return rows;
}

function folderOptions(tree: Tree): FolderOption[] {
  const out: FolderOption[] = [];
  const walk = (nodes: FolderNode[], depth: number, ancestry: readonly string[]) => {
    for (const node of nodes) {
      const path = [...ancestry, node.folder.id];
      out.push({
        id: node.folder.id,
        name: node.folder.name,
        depth,
        ancestry: path,
      });
      walk(node.children, depth + 1, path);
    }
  };
  walk(tree.roots, 0, []);
  return out;
}

const ROW =
  "group relative flex min-h-17 items-center gap-x-3 py-3 pr-3 transition-colors focus-within:bg-paper-low hover:bg-paper-low";

function FolderRow({
  folder,
  depth,
  noteCount,
  folderCount,
  open,
  busy,
  options,
  dropping,
  canDrop,
  onDragTarget,
  onDropNote,
  creatingHere,
  onToggle,
  onStartCreate,
  onCancelCreate,
  onCreate,
  onRename,
  onMove,
  onDelete,
  deleteError,
}: {
  folder: NoteFolder;
  depth: number;
  noteCount: number;
  folderCount: number;
  open: boolean;
  busy: boolean;
  options: FolderOption[];
  dropping: boolean;
  canDrop: boolean;
  onDragTarget: (over: boolean) => void;
  onDropNote: () => void;
  creatingHere: boolean;
  onToggle: () => void;
  onStartCreate: () => void;
  onCancelCreate: () => void;
  onCreate: (name: string) => void;
  onRename: (name: string, onSuccess: () => void) => void;
  onMove: (parentId: string | null) => void;
  onDelete: () => void;
  deleteError: string | null;
}) {
  const [mode, setMode] = useState<"idle" | "renaming">("idle");
  const [confirming, setConfirming] = useState(false);

  if (mode === "renaming") {
    return (
      <NameInput
        label={`Rename ${folder.name}`}
        initial={folder.name}
        confirmLabel="Rename"
        depth={depth}
        busy={busy}
        onCancel={() => setMode("idle")}
        onSubmit={(name) => {
          if (name === folder.name) setMode("idle");
          else onRename(name, () => setMode("idle"));
        }}
      />
    );
  }

  const destinations = options.filter((o) => !o.ancestry.includes(folder.id));

  return (
    <>
      <div
        onDragOver={
          canDrop
            ? (event) => {
                event.preventDefault();
                if (!dropping) onDragTarget(true);
              }
            : undefined
        }
        onDragLeave={
          canDrop
            ? (event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onDragTarget(false);
              }
            : undefined
        }
        onDrop={
          canDrop
            ? (event) => {
                event.preventDefault();
                onDropNote();
              }
            : undefined
        }
        className={`${ROW} ${dropping ? "bg-paper-low outline-2 -outline-offset-2 outline-accent" : ""}`}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          style={indentFor(depth)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Chevron open={open} />
          <span
            aria-hidden
            className="grid h-10 w-10 shrink-0 place-items-center rounded-cover border border-line bg-paper-container text-ink-variant"
          >
            <FolderGlyph />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-ui text-body font-semibold wrap-anywhere text-ink">{folder.name}</span>
            <span className="font-ui text-ui font-normal text-ink-variant">
              <span className="tabular-nums">{noteCount}</span> note{noteCount === 1 ? "" : "s"}
            </span>
          </span>
        </button>

        <RowMenu
          name={folder.name}
          currentId={folder.parentId}
          options={destinations}
          onMove={onMove}
          items={[
            { label: "New folder inside", onSelect: onStartCreate, disabled: busy },
            { label: "Rename", onSelect: () => setMode("renaming"), disabled: busy },
            { label: "Move to…", move: true, disabled: busy },
            {
              label: "Delete",
              onSelect: () => (noteCount === 0 ? onDelete() : setConfirming(true)),
              danger: true,
              disabled: busy,
            },
          ]}
        />
      </div>

      <ConfirmDialog
        open={confirming}
        title={`Delete \u201c${folder.name}\u201d?`}
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        danger
        pending={busy}
        error={deleteError}
        onCancel={() => setConfirming(false)}
        onConfirm={onDelete}
      >
        {deleteSummary(noteCount, folderCount)} It can&rsquo;t be undone.
      </ConfirmDialog>

      {creatingHere && (
        <NameInput
          label={`New folder inside ${folder.name}`}
          initial=""
          confirmLabel="Create"
          depth={depth + 1}
          busy={busy}
          onCancel={onCancelCreate}
          onSubmit={onCreate}
        />
      )}
    </>
  );
}

function NoteRow({
  note,
  depth,
  busy,
  options,
  onOpen,
  onMove,
  onDelete,
  onDragStart,
  onDragEnd,
}: {
  note: NoteSummary;
  depth: number;
  busy: boolean;
  options: FolderOption[];
  onOpen: () => void;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", note.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={ROW}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${note.title}`}
        data-note-open={note.id}
        style={indentFor(depth)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-card text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden
          className="grid h-10 w-10 shrink-0 place-items-center rounded-cover border border-line bg-tint-note text-ink-variant"
        >
          <NoteGlyph />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-ui text-body font-semibold wrap-anywhere text-ink">{note.title}</span>
          <span className="flex flex-wrap gap-x-3 font-ui text-ui font-normal text-ink-variant">
            <span>
              <span className="tabular-nums">{note.pageCount}</span> page
              {note.pageCount === 1 ? "" : "s"}
            </span>
            <span>{formatRelative(note.updatedAt)}</span>
          </span>
        </span>
      </button>

      <RowMenu
        name={note.title}
        currentId={note.folderId}
        options={options}
        onMove={onMove}
        items={[
          { label: "Move to…", move: true, disabled: busy },
          { label: "Delete", onSelect: onDelete, danger: true },
        ]}
      />
    </div>
  );
}

function deleteSummary(notes: number, folders: number): string {
  const noteText = `${notes} note${notes === 1 ? "" : "s"}`;
  if (folders === 0) return `This deletes ${noteText} inside it.`;
  return `This deletes ${noteText} and ${folders} folder${folders === 1 ? "" : "s"} inside it.`;
}

function indentFor(depth: number): { paddingLeft: string } {
  return { paddingLeft: `${12 + depth * 14}px` };
}

function NameInput({
  label,
  initial,
  confirmLabel,
  depth = 0,
  busy,
  onSubmit,
  onCancel,
}: {
  label: string;
  initial: string;
  confirmLabel: string;
  depth?: number;
  busy: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const trimmed = value.trim();
  const valid = trimmed.length > 0 && trimmed.length <= 120;

  return (
    <form
      className="flex items-center gap-2 py-2 pr-4"
      style={indentFor(depth)}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !busy) onSubmit(trimmed);
      }}
    >
      <input
        ref={ref}
        value={value}
        aria-label={label}
        placeholder="Folder name"
        autoComplete="off"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        className="h-11 min-w-0 flex-1 rounded-card border border-outline bg-paper-raised px-3 font-ui text-ui font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:text-input-phone"
      />
      <button type="submit" disabled={!valid || busy} className={`${BUTTON_SOLID} px-4`}>
        {confirmLabel}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="h-11 rounded-card px-3 font-ui text-ui text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        Cancel
      </button>
    </form>
  );
}

const collapsedKey = (profileId: string | null) => `atrium.notes.collapsed.${profileId ?? "none"}`;

function readCollapsed(profileId: string | null): ReadonlySet<string> {
  try {
    const raw = window.localStorage.getItem(collapsedKey(profileId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

function useCollapsedFolders(profileId: string | null): [ReadonlySet<string>, (id: string) => void] {
  const [stored, setStored] = useState(() => ({ profileId, collapsed: readCollapsed(profileId) }));
  if (stored.profileId !== profileId) setStored({ profileId, collapsed: readCollapsed(profileId) });

  const toggle = useCallback((id: string) => {
    setStored((prev) => {
      const next = new Set(prev.collapsed);
      if (!next.delete(id)) next.add(id);
      try {
        window.localStorage.setItem(collapsedKey(prev.profileId), JSON.stringify([...next]));
      } catch {
        // Nothing to do and nothing to say: the fold still applies for this
        // session, it just will not be remembered.
      }
      return { profileId: prev.profileId, collapsed: next };
    });
  }, []);

  return [stored.collapsed, toggle];
}

function NoteGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4.5 w-4.5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 3.5h9.5L19 7v13.5H6z" />
      <path strokeLinecap="round" d="M9.5 10h6M9.5 13.5h6M9.5 17h4" />
    </svg>
  );
}

function FolderGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4.5 w-4.5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 6.5h6l2 2.5h9v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
    </svg>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      aria-hidden
      className={`h-3.5 w-3.5 shrink-0 text-ink-variant transition-transform duration-200 ease-paper motion-reduce:transition-none ${
        open ? "rotate-90" : ""
      }`}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
    </svg>
  );
}

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  const seconds = Math.max(0, (Date.now() - then) / 1000);
  const minutes = seconds / 60;
  const hours = minutes / 60;
  const days = hours / 24;

  if (seconds < 60) return "Just now";
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  if (days < 7) return `${Math.floor(days)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-tile border border-line bg-paper-raised px-6 py-16 text-center shadow-l1">
      <p className="font-display text-title font-medium text-ink">{title}</p>
      <p className="max-w-md text-ink-variant">{body}</p>
      {action}
    </div>
  );
}
