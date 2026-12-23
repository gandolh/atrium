import { useEffect, useMemo, useRef, useState } from "react";
import type { LatexFile } from "@ebook-reader/shared";

import { ConfirmDialog } from "../components/ConfirmDialog";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/Menu";
import { DotsIcon } from "../components/ui/icons";
import { buildFileTree, dirnameOf, formatBytes, isTextPath, type TreeNode } from "./latex-paths";

interface LatexFileTreeProps {
  files: LatexFile[];
  openPath: string | null;
  entrypoint: string;
  busy?: boolean;
  onOpen: (path: string) => void;
  onCreate: (path: string) => void;
  onRename: (from: string, to: string) => void;
  onDelete: (path: string) => void;
  onSetEntrypoint: (path: string) => void;
}

export function LatexFileTree({
  files,
  openPath,
  entrypoint,
  busy = false,
  onOpen,
  onCreate,
  onRename,
  onDelete,
  onSetEntrypoint,
}: LatexFileTreeProps) {
  const tree = useMemo(() => buildFileTree(files), [files]);
  const [creating, setCreating] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <h3 className="font-ui text-micro font-semibold text-ink-variant ">Files</h3>
        <button
          type="button"
          onClick={() => setCreating(true)}
          disabled={busy || creating}
          className="rounded-card px-2 py-1 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        >
          + New file
        </button>
      </div>

      {creating && (
        <PathInput
          label="New file path"
          placeholder="chapter-2.tex"
          initial=""
          confirmLabel="Create"
          onCancel={() => setCreating(false)}
          onSubmit={(path) => {
            setCreating(false);
            onCreate(path);
          }}
        />
      )}

      <ul className="min-h-0 flex-1 list-none overflow-y-auto border-y border-line-soft/60 py-1">
        {tree.length === 0 ? (
          <li className="px-3 py-6 text-center font-ui text-xs text-ink-variant">This project has no files yet.</li>
        ) : (
          tree.map((node) => (
            <TreeRow
              key={node.path}
              node={node}
              depth={0}
              openPath={openPath}
              entrypoint={entrypoint}
              busy={busy}
              collapsed={collapsed}
              onToggleDir={(path) =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(path)) next.add(path);
                  return next;
                })
              }
              onOpen={onOpen}
              onRename={onRename}
              onDelete={onDelete}
              onSetEntrypoint={onSetEntrypoint}
            />
          ))
        )}
      </ul>

      <p className="px-3 py-2 font-ui text-micro text-ink-variant">
        {files.length} {files.length === 1 ? "file" : "files"} · {formatBytes(totalBytes)}
      </p>
    </div>
  );
}

function TreeRow({
  node,
  depth,
  openPath,
  entrypoint,
  busy,
  collapsed,
  onToggleDir,
  onOpen,
  onRename,
  onDelete,
  onSetEntrypoint,
}: {
  node: TreeNode;
  depth: number;
  openPath: string | null;
  entrypoint: string;
  busy: boolean;
  collapsed: ReadonlySet<string>;
  onToggleDir: (path: string) => void;
  onOpen: (path: string) => void;
  onRename: (from: string, to: string) => void;
  onDelete: (path: string) => void;
  onSetEntrypoint: (path: string) => void;
}) {
  const indent = { paddingLeft: `${12 + depth * 14}px` };

  if (node.kind === "dir") {
    const isOpen = !collapsed.has(node.path);
    return (
      <li>
        <button
          type="button"
          onClick={() => onToggleDir(node.path)}
          aria-expanded={isOpen}
          style={indent}
          className="flex w-full items-center gap-1.5 py-1.5 pr-3 text-left font-ui text-xs font-semibold text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Chevron open={isOpen} />
          {node.name}
        </button>
        {isOpen && (
          <ul className="list-none">
            {node.children.map((child) => (
              <TreeRow
                key={child.path}
                node={child}
                depth={depth + 1}
                openPath={openPath}
                entrypoint={entrypoint}
                busy={busy}
                collapsed={collapsed}
                onToggleDir={onToggleDir}
                onOpen={onOpen}
                onRename={onRename}
                onDelete={onDelete}
                onSetEntrypoint={onSetEntrypoint}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <FileRow
      node={node}
      style={indent}
      isOpen={openPath === node.path}
      isEntrypoint={entrypoint === node.path}
      busy={busy}
      onOpen={onOpen}
      onRename={onRename}
      onDelete={onDelete}
      onSetEntrypoint={onSetEntrypoint}
    />
  );
}

const ITEM = "block w-full cursor-default px-3 py-2 text-left text-sm outline-none max-[820px]:py-3";

function FileRow({
  node,
  style,
  isOpen,
  isEntrypoint,
  busy,
  onOpen,
  onRename,
  onDelete,
  onSetEntrypoint,
}: {
  node: Extract<TreeNode, { kind: "file" }>;
  style: { paddingLeft: string };
  isOpen: boolean;
  isEntrypoint: boolean;
  busy: boolean;
  onOpen: (path: string) => void;
  onRename: (from: string, to: string) => void;
  onDelete: (path: string) => void;
  onSetEntrypoint: (path: string) => void;
}) {
  const [mode, setMode] = useState<"idle" | "renaming">("idle");
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const editable = isTextPath(node.path);

  if (mode === "renaming") {
    return (
      <li>
        <PathInput
          label={`Rename ${node.name}`}
          placeholder={node.path}
          initial={node.path}
          confirmLabel="Rename"
          onCancel={() => setMode("idle")}
          onSubmit={(to) => {
            setMode("idle");
            if (to !== node.path) onRename(node.path, to);
          }}
        />
      </li>
    );
  }

  return (
    <li
      className={`flex items-center gap-1 pr-1 transition-colors focus-within:bg-paper-raised hover:bg-paper-raised ${
        isOpen ? "bg-paper-raised" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(node.path)}
        aria-current={isOpen ? "true" : undefined}
        style={style}
        className="flex min-w-0 flex-1 items-baseline gap-2 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span
          title={`${node.path} · ${formatBytes(node.file.sizeBytes)}`}
          className={`min-w-0 flex-1 truncate font-ui text-sm ${
            isOpen ? "font-semibold text-ink" : "font-medium text-ink-variant"
          } ${editable ? "" : "italic"}`}
        >
          {node.name}
        </span>
        {isEntrypoint && <span className="shrink-0 font-ui text-micro font-semibold text-ink-variant ">main</span>}
      </button>

      <Menu modal={false}>
        <MenuTrigger
          ref={trigger}
          aria-label={`More actions for ${node.name}`}
          disabled={busy}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-card text-ink transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 max-[820px]:h-11 max-[820px]:w-11"
        >
          <DotsIcon className="h-[18px] w-[18px]" />
        </MenuTrigger>
        <MenuPopup
          align="end"
          className="w-48 overflow-hidden rounded-card border border-line bg-paper-raised font-ui shadow-float"
        >
          {editable && !isEntrypoint && (
            <MenuItem
              onClick={() => onSetEntrypoint(node.path)}
              className={`${ITEM} text-ink data-[highlighted]:bg-paper-low`}
            >
              Make main file
            </MenuItem>
          )}
          <MenuItem onClick={() => setMode("renaming")} className={`${ITEM} text-ink data-[highlighted]:bg-paper-low`}>
            Rename
          </MenuItem>
          <MenuSeparator className="my-1 h-px bg-line-soft" />
          <MenuItem
            onClick={() => setConfirming(true)}
            className={`${ITEM} text-danger data-[highlighted]:bg-danger-soft/50`}
          >
            Delete
          </MenuItem>
        </MenuPopup>
      </Menu>
      <ConfirmDialog
        open={confirming}
        title={`Delete \u201c${node.name}\u201d?`}
        confirmLabel="Delete"
        danger
        finalFocus={trigger}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onDelete(node.path);
        }}
      >
        It can&rsquo;t be undone.
      </ConfirmDialog>
    </li>
  );
}

function PathInput({
  label,
  placeholder,
  initial,
  confirmLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  placeholder: string;
  initial: string;
  confirmLabel: string;
  onSubmit: (path: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const dir = dirnameOf(initial);
    if (dir) ref.current?.setSelectionRange(dir.length + 1, initial.length);
    else ref.current?.select();
  }, [initial]);

  const trimmed = value.trim();
  const valid = trimmed.length > 0 && !trimmed.startsWith("/") && !trimmed.endsWith("/");

  return (
    <form
      className="flex items-center gap-1.5 px-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSubmit(trimmed);
      }}
    >
      <input
        ref={ref}
        value={value}
        aria-label={label}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        className="h-9 min-w-0 flex-1 rounded-card border border-outline bg-paper-raised px-3 font-ui text-ui text-ink  focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:text-input-phone"
      />
      <button
        type="submit"
        disabled={!valid}
        className="rounded-card bg-ink-fill px-2 py-1 font-ui text-micro font-semibold text-on-ink-fill transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40"
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-card px-1.5 py-1 font-ui text-micro text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        Cancel
      </button>
    </form>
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
      className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ease-paper motion-reduce:transition-none ${
        open ? "rotate-90" : ""
      }`}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
    </svg>
  );
}
