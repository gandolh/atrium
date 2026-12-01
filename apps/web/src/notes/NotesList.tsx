import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { NoteFolder, NoteSummary } from "@ebook-reader/shared";

import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { AppHeader } from "../components/AppHeader";
import { BUTTON, BUTTON_SOLID } from "../components/button-styles";
import { PAGE_FRAME, PAGE_TITLE } from "../components/page-frame";
import { FolderPlusIcon, PlusIcon } from "../components/places";
import { useActiveProfileId } from "../lib/auth";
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

export function NotesList() {
  useApplyTheme();
  const navigate = useNavigate();
  const { data: notes, isLoading, isError, refetch } = useNotesList();
  const { data: folders } = useNoteFolders();
  const create = useCreateNote();
  const remove = useDeleteNote();
  const createFolder = useCreateFolder();
  const updateFolder = useUpdateFolder();
  const deleteFolder = useDeleteFolder();
  const moveNote = useMoveNote();

  const profileId = useActiveProfileId();
  const [collapsed, toggleCollapsed] = useCollapsedFolders(profileId);
  const [creatingUnder, setCreatingUnder] = useState<string | null | undefined>(undefined);

  const tree = useMemo(() => buildFolderTree(folders ?? [], notes ?? []), [folders, notes]);
  const rows = useMemo(() => flattenTree(tree, collapsed), [tree, collapsed]);
  const options = useMemo(() => folderOptions(tree), [tree]);

  const busy =
    createFolder.isPending ||
    updateFolder.isPending ||
    deleteFolder.isPending ||
    moveNote.isPending ||
    remove.isPending;

  function openNote(id: string) {
    void navigate({ to: "/notes", search: { note: id } });
  }

  function newNote() {
    create.mutate(undefined, { onSuccess: (note) => openNote(note.id) });
  }

  const newFolderButton = (extra: string) => (
    <button type="button" onClick={() => setCreatingUnder(null)} disabled={busy} className={`${BUTTON} ${extra}`}>
      <FolderPlusIcon />
      New folder
    </button>
  );
  const newNoteButton = (extra: string) => (
    <button type="button" onClick={newNote} disabled={create.isPending} className={`${BUTTON_SOLID} ${extra}`}>
      <PlusIcon />
      {create.isPending ? "Creating…" : "New note"}
    </button>
  );
  const actions = (
    <>
      {newFolderButton("")}
      {newNoteButton("")}
    </>
  );
  const phoneActions = (
    <>
      {newFolderButton("h-12 w-full")}
      {newNoteButton("h-12 w-full")}
    </>
  );

  const hasAnything = (notes?.length ?? 0) > 0 || (folders?.length ?? 0) > 0;

  return (
    <main className={`${PAGE_FRAME} gap-5 text-ink`}>
      <AppHeader actions={actions} />

      <section aria-label="Notes" className="flex flex-col gap-5 max-[820px]:gap-4">
        <h1 className={PAGE_TITLE}>Notes</h1>

        <div className="grid grid-cols-2 gap-3 min-[821px]:hidden">{phoneActions}</div>

        {isLoading ? (
          <div
            className="flex max-w-180 flex-col divide-y divide-line overflow-hidden rounded-tile border border-line bg-paper-raised shadow-l1"
            aria-hidden
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <div className="h-10 w-10 shrink-0 rounded-cover bg-paper-container motion-safe:animate-pulse" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <div className="h-3.5 w-1/3 rounded-sm bg-paper-container motion-safe:animate-pulse" />
                  <div className="h-3 w-1/4 rounded-sm bg-paper-container motion-safe:animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            title="Couldn't load your notes"
            body="The API may be offline. Start it with npm run dev and refresh."
            action={
              <button type="button" onClick={() => void refetch()} className={BUTTON}>
                Try again
              </button>
            }
          />
        ) : !hasAnything && creatingUnder === undefined ? (
          <EmptyState
            title="No notes yet"
            body="Create your first note to draw, sketch, and write — with a pen, highlighter, and text."
            action={
              <button type="button" onClick={newNote} className={BUTTON}>
                New note
              </button>
            }
          />
        ) : (
          <div className="flex max-w-180 flex-col divide-y divide-line overflow-hidden rounded-tile border border-line bg-paper-raised shadow-l1">
            {creatingUnder === null && (
              <NameInput
                label="New folder name"
                initial=""
                confirmLabel="Create"
                onCancel={() => setCreatingUnder(undefined)}
                onSubmit={(name) => {
                  setCreatingUnder(undefined);
                  createFolder.mutate({ name, parentId: null });
                }}
              />
            )}

            {rows.map((row) =>
              row.kind === "folder" ? (
                <FolderRow
                  key={`f:${row.folder.id}`}
                  folder={row.folder}
                  depth={row.depth}
                  noteCount={row.noteCount}
                  open={!collapsed.has(row.folder.id)}
                  busy={busy}
                  options={options}
                  creatingHere={creatingUnder === row.folder.id}
                  onToggle={() => toggleCollapsed(row.folder.id)}
                  onStartCreate={() => setCreatingUnder(row.folder.id)}
                  onCancelCreate={() => setCreatingUnder(undefined)}
                  onCreate={(name) => {
                    setCreatingUnder(undefined);
                    createFolder.mutate({ name, parentId: row.folder.id });
                  }}
                  onRename={(name) => updateFolder.mutate({ id: row.folder.id, name })}
                  onMove={(parentId) => updateFolder.mutate({ id: row.folder.id, parentId })}
                  onDelete={() => deleteFolder.mutate(row.folder.id)}
                />
              ) : (
                <NoteRow
                  key={`n:${row.note.id}`}
                  note={row.note}
                  depth={row.depth}
                  busy={busy}
                  options={options}
                  onOpen={() => openNote(row.note.id)}
                  onMove={(folderId) => moveNote.mutate({ id: row.note.id, folderId })}
                  onDelete={() => remove.mutate(row.note)}
                />
              ),
            )}

            {rows.length === 0 && (
              <p className="px-4 py-6 text-center font-ui text-micro text-ink-variant">Nothing here yet.</p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

interface FolderNode {
  folder: NoteFolder;
  children: FolderNode[];
  notes: NoteSummary[];
  noteCount: number;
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
        };
      });
  }

  return { roots: build(null, 0, new Set()), rootNotes: notesOf.get(null) ?? [] };
}

type Row =
  | { kind: "folder"; depth: number; folder: NoteFolder; noteCount: number }
  | { kind: "note"; depth: number; note: NoteSummary };

function flattenTree(tree: Tree, collapsed: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  const walk = (nodes: FolderNode[], depth: number) => {
    for (const node of nodes) {
      rows.push({ kind: "folder", depth, folder: node.folder, noteCount: node.noteCount });
      if (collapsed.has(node.folder.id)) continue;
      walk(node.children, depth + 1);
      for (const note of node.notes) rows.push({ kind: "note", depth: depth + 1, note });
    }
  };
  walk(tree.roots, 0);
  for (const note of tree.rootNotes) rows.push({ kind: "note", depth: 0, note });
  return rows;
}

interface FolderOption {
  id: string;
  label: string;
  depth: number;
  ancestry: readonly string[];
}

function folderOptions(tree: Tree): FolderOption[] {
  const out: FolderOption[] = [];
  const walk = (nodes: FolderNode[], depth: number, ancestry: readonly string[]) => {
    for (const node of nodes) {
      const path = [...ancestry, node.folder.id];
      out.push({
        id: node.folder.id,
        label: `${"\u00a0\u00a0".repeat(depth)}${node.folder.name}`,
        depth,
        ancestry: path,
      });
      walk(node.children, depth + 1, path);
    }
  };
  walk(tree.roots, 0, []);
  return out;
}

function FolderRow({
  folder,
  depth,
  noteCount,
  open,
  busy,
  options,
  creatingHere,
  onToggle,
  onStartCreate,
  onCancelCreate,
  onCreate,
  onRename,
  onMove,
  onDelete,
}: {
  folder: NoteFolder;
  depth: number;
  noteCount: number;
  open: boolean;
  busy: boolean;
  options: FolderOption[];
  creatingHere: boolean;
  onToggle: () => void;
  onStartCreate: () => void;
  onCancelCreate: () => void;
  onCreate: (name: string) => void;
  onRename: (name: string) => void;
  onMove: (parentId: string | null) => void;
  onDelete: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "renaming" | "confirming">("idle");

  if (mode === "renaming") {
    return (
      <NameInput
        label={`Rename ${folder.name}`}
        initial={folder.name}
        confirmLabel="Rename"
        depth={depth}
        onCancel={() => setMode("idle")}
        onSubmit={(name) => {
          setMode("idle");
          if (name !== folder.name) onRename(name);
        }}
      />
    );
  }

  const destinations = options.filter((o) => !o.ancestry.includes(folder.id));

  return (
    <>
      <div className="group relative flex min-h-17 flex-wrap items-center gap-x-3 gap-y-0 py-3 pr-4 transition-colors focus-within:bg-paper-low hover:bg-paper-low max-[479px]:pb-1 min-[480px]:flex-nowrap">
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

        {mode === "confirming" ? (
          <span className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setMode("idle");
                onDelete();
              }}
              className="h-11 rounded-card px-3 font-ui text-ui font-semibold text-danger transition hover:opacity-80 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Delete folder?
            </button>
            <button
              type="button"
              onClick={() => setMode("idle")}
              className="h-11 rounded-card px-3 font-ui text-ui text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              No
            </button>
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-4 max-[479px]:basis-full max-[479px]:justify-between max-[479px]:pl-16">
            <MoveSelect
              label={`Move ${folder.name} into another folder`}
              value={folder.parentId}
              rootLabel="Notes"
              options={destinations}
              disabled={busy}
              onChange={onMove}
            />
            <RowAction label={`New folder inside ${folder.name}`} onClick={onStartCreate} disabled={busy}>
              + Folder
            </RowAction>
            <RowAction label={`Rename ${folder.name}`} onClick={() => setMode("renaming")} disabled={busy}>
              Rename
            </RowAction>
            <RowAction label={`Delete ${folder.name}`} onClick={() => setMode("confirming")} disabled={busy}>
              Delete
            </RowAction>
          </span>
        )}
      </div>

      {creatingHere && (
        <NameInput
          label={`New folder inside ${folder.name}`}
          initial=""
          confirmLabel="Create"
          depth={depth + 1}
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
}: {
  note: NoteSummary;
  depth: number;
  busy: boolean;
  options: FolderOption[];
  onOpen: () => void;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
}) {
  return (
    <div className="group relative flex min-h-17 flex-wrap items-center gap-x-3 gap-y-0 py-3 pr-4 transition-colors focus-within:bg-paper-low hover:bg-paper-low max-[479px]:pb-1 min-[480px]:flex-nowrap">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${note.title}`}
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

      <span className="flex shrink-0 items-center gap-4 max-[479px]:basis-full max-[479px]:justify-between max-[479px]:pl-16">
        <MoveSelect
          label={`File ${note.title} in a folder`}
          value={note.folderId}
          rootLabel="Notes"
          options={options}
          disabled={busy}
          onChange={onMove}
        />
        <RowAction label={`Delete ${note.title}`} onClick={onDelete} danger>
          Delete
        </RowAction>
      </span>
    </div>
  );
}

function indentFor(depth: number): { paddingLeft: string } {
  return { paddingLeft: `${12 + depth * 14}px` };
}

function RowAction({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`h-11 rounded-card px-3 font-ui text-ui font-medium transition focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${
        danger ? "text-ink-variant hover:text-danger focus-visible:text-danger" : "text-ink-variant hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function MoveSelect({
  label,
  value,
  rootLabel,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string | null;
  rootLabel: string;
  options: FolderOption[];
  disabled?: boolean;
  onChange: (folderId: string | null) => void;
}) {
  return (
    <span className="relative inline-flex items-center">
      <select
        aria-label={label}
        title={label}
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
        className="quiet-select flex h-9 max-w-40 appearance-none items-center rounded-card border border-outline bg-paper-raised pr-8 pl-3 font-ui text-ui font-medium text-ink transition hover:bg-paper-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 max-[820px]:h-11"
      >
        <option value="">{rootLabel}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 h-4 w-4 text-ink-variant" />
    </span>
  );
}

function NameInput({
  label,
  initial,
  confirmLabel,
  depth = 0,
  onSubmit,
  onCancel,
}: {
  label: string;
  initial: string;
  confirmLabel: string;
  depth?: number;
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
        if (valid) onSubmit(trimmed);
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
        className="h-11 min-w-0 flex-1 rounded-card border border-outline bg-paper-raised px-3 font-ui text-ui font-normal text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <button type="submit" disabled={!valid} className={`${BUTTON_SOLID} px-4`}>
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
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    setCollapsed(readCollapsed(profileId));
  }, [profileId]);

  const toggle = useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        try {
          window.localStorage.setItem(collapsedKey(profileId), JSON.stringify([...next]));
        } catch {
          // Nothing to do and nothing to say: the fold still applies for this
          // session, it just will not be remembered.
        }
        return next;
      });
    },
    [profileId],
  );

  return [collapsed, toggle];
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

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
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
