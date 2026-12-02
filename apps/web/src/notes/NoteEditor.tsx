import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { NotePage } from "@ebook-reader/shared";

import { useSession } from "../../vendor/ward/ward-auth-react.js";
import { RecoveredBanner } from "../components/RecoveredBanner";
import { useActiveProfileId } from "../lib/auth";
import { usePrefersReducedMotion } from "../lib/motion";
import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import {
  clearNoteStash,
  readNoteStash,
  writeNoteStash,
  type NoteStashOwner,
  type StashedNote,
} from "../lib/unsaved-stash";
import { BLANK_PAGE, NoteSheet, NoteToolbar, downloadPagePng, useNoteKit } from "../note-kit";
import { fetchNotePdf } from "./notes-api";
import { useNote, useNoteAutosave } from "./use-notes";

function storedTitle(title: string): string {
  return title.trim() || "Untitled note";
}

function sameNote(copy: { title: string; pages: NotePage[] }, server: { title: string; pages: NotePage[] }): boolean {
  return (
    storedTitle(copy.title) === storedTitle(server.title) && JSON.stringify(copy.pages) === JSON.stringify(server.pages)
  );
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportFilename(title: string, suffix: string): string {
  const base = title
    .replace(/["\\/:*?<>|]/g, "")
    .trim()
    .slice(0, 80);
  return `${base || "note"}${suffix}`;
}

export function NoteEditor({ id }: { id: string }) {
  useApplyTheme();
  const navigate = useNavigate();
  const query = useNote(id);
  const { status: saveStatus, track, markDirty, isDirty, save } = useNoteAutosave(id);

  const [title, setTitle] = useState("");
  const [pages, setPages] = useState<NotePage[]>([]);
  const [loaded, setLoaded] = useState(false);

  const kit = useNoteKit({ pages, onPagesChange: setPages });
  const { page, pageIndex, replacePages } = kit;

  const [exporting, setExporting] = useState<null | "pdf" | "png">(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const seededRef = useRef<{ title: string; pages: NotePage[] } | null>(null);

  useEffect(() => {
    if (query.data && !loaded) {
      const seeded = {
        title: query.data.title,
        pages: query.data.pages.length ? query.data.pages : [BLANK_PAGE],
      };
      seededRef.current = seeded;
      setTitle(seeded.title);
      setPages(seeded.pages);
      setLoaded(true);
    }
  }, [query.data, loaded]);

  const session = useSession();
  const accountId = session.status === "signed_in" ? session.user.id : null;
  const profileId = useActiveProfileId();
  const owner = useMemo<NoteStashOwner | null>(
    () => (accountId && profileId ? { accountId, profileId, noteId: id } : null),
    [accountId, profileId, id],
  );
  const ownerRef = useRef(owner);
  if (owner) ownerRef.current = owner;
  const [recovered, setRecovered] = useState<StashedNote | null>(null);
  const recoveredRef = useRef(recovered);
  recoveredRef.current = recovered;
  const copyReadyRef = useRef(false);
  const latestRef = useRef({ title, pages });
  latestRef.current = { title, pages };

  useEffect(() => {
    const seeded = seededRef.current;
    if (!owner || !loaded || !seeded) return;
    let cancelled = false;
    copyReadyRef.current = false;
    void readNoteStash(owner).then((copy) => {
      if (cancelled) return;
      copyReadyRef.current = true;
      if (!copy) return;
      if (sameNote(copy, seeded)) void clearNoteStash(owner);
      else setRecovered(copy);
    });
    return () => {
      cancelled = true;
    };
  }, [owner, loaded]);

  const saveWithCopy = useCallback((): Promise<void> => {
    const who = ownerRef.current;
    if (!who) return save();
    const copying = () => copyReadyRef.current && !recoveredRef.current;
    if (copying() && isDirty()) void writeNoteStash(who, latestRef.current);
    const run = save();
    run.then(
      () => {
        if (copying() && !isDirty()) void clearNoteStash(who);
      },
      () => undefined,
    );
    return run;
  }, [isDirty, save]);

  const restoreRecovered = useCallback(() => {
    const copy = recoveredRef.current;
    if (!copy) return;
    replacePages(copy.pages.length ? copy.pages : [BLANK_PAGE]);
    setTitle(copy.title);
    setRecovered(null);
  }, [replacePages]);

  const discardRecovered = useCallback(() => {
    const who = ownerRef.current;
    if (who && recoveredRef.current) void clearNoteStash(who);
    setRecovered(null);
  }, []);

  track({ title, pages });

  const maxWaitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const seeded = seededRef.current;
    if (seeded && seeded.title === title && seeded.pages === pages) return;
    markDirty();
    const fire = () => {
      if (maxWaitRef.current) clearTimeout(maxWaitRef.current);
      maxWaitRef.current = null;
      saveWithCopy().catch(() => undefined);
    };
    maxWaitRef.current ??= setTimeout(fire, 5000);
    const t = setTimeout(fire, 900);
    return () => clearTimeout(t);
  }, [title, pages, loaded, markDirty, saveWithCopy]);

  useEffect(() => {
    const flush = () => {
      if (isDirty()) saveWithCopy().catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      if (maxWaitRef.current) clearTimeout(maxWaitRef.current);
      flush();
    };
  }, [isDirty, saveWithCopy]);

  async function exportPdf() {
    setExportError(null);
    setExporting("pdf");
    try {
      const name = title.trim() || "Untitled note";
      await saveWithCopy();
      downloadBlob(await fetchNotePdf(id), exportFilename(name, ".pdf"));
    } catch {
      setExportError("Couldn't export this note.");
    } finally {
      setExporting(null);
    }
  }

  async function exportPng() {
    setExportError(null);
    setExporting("png");
    try {
      const name = title.trim() || "Untitled note";
      await downloadPagePng(page, exportFilename(name, `-page-${pageIndex + 1}.png`));
    } catch {
      setExportError("Couldn't export this page.");
    } finally {
      setExporting(null);
    }
  }

  if (query.isLoading || !loaded) {
    return (
      <main className="grid min-h-[calc(100vh-var(--dock-height,0px))] place-items-center bg-reader-bg text-ink">
        <p className="text-ink-variant">Opening note…</p>
      </main>
    );
  }
  if (query.isError) {
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12 text-ink">
        <h1 className="font-display text-2xl font-semibold">Couldn't open this note</h1>
        <Link to="/notes" className="w-fit rounded-sm border border-line-soft px-4 py-2 text-sm font-medium">
          Back to notes
        </Link>
      </main>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] flex-col bg-reader-bg text-ink">
      <div className="sticky top-0 z-sticky flex flex-col border-b border-line-soft/50 bg-paper/95 backdrop-blur-sm">
        <header className="flex items-center gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={() => void navigate({ to: "/notes" })}
            className="rounded-sm px-2 py-1 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            aria-label="Back to notes"
          >
            ← Notes
          </button>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Note title"
            className="min-w-0 flex-1 rounded-sm bg-transparent px-1 font-display text-lg font-semibold text-ink outline-none focus:bg-paper-low"
            placeholder="Untitled note"
          />
          <span role="status" className="shrink-0 font-ui text-xs text-ink-variant">
            {saveStatus === "failing" ? "Not saved — retrying" : ""}
          </span>
          <div className="flex items-center gap-1">
            <IconBtn label="Undo" disabled={!kit.canUndo} onClick={kit.undo}>
              ↶
            </IconBtn>
            <IconBtn label="Redo" disabled={!kit.canRedo} onClick={kit.redo}>
              ↷
            </IconBtn>
            <ExportControl
              exporting={exporting}
              onExportPdf={() => void exportPdf()}
              onExportPng={() => void exportPng()}
              pageLabel={`page ${pageIndex + 1}`}
            />
          </div>
        </header>

        {exportError && (
          <p role="status" className="px-4 pb-2 font-ui text-xs text-danger">
            {exportError}
          </p>
        )}

        {saveStatus === "too-large" && (
          <p role="alert" className="px-4 pb-2 font-ui text-xs text-danger">
            This note is too large to save. Your latest changes are only on this screen. Remove some ink, or move pages
            into a new note, and it will save again.
          </p>
        )}

        {recovered && (
          <RecoveredBanner
            subject="this note"
            at={recovered.at}
            onRestore={restoreRecovered}
            onDiscard={discardRecovered}
            className="border-y border-line-soft/50 px-4"
          />
        )}

        <NoteToolbar kit={kit} />
      </div>

      <div className="flex flex-1 justify-center overflow-auto bg-paper-low px-4 py-6">
        <NoteSheet kit={kit} />
      </div>
    </div>
  );
}

function ExportControl({
  exporting,
  onExportPdf,
  onExportPng,
  pageLabel,
}: {
  exporting: null | "pdf" | "png";
  onExportPdf: () => void;
  onExportPng: () => void;
  pageLabel: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const busy = exporting !== null;
  const item = `rounded-chip px-2 py-1 font-ui text-xs font-medium text-ink-variant hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent ${
    reducedMotion ? "" : "transition"
  }`;
  return (
    <div
      className="ml-1 flex items-center gap-0.5 rounded-chip bg-paper-low px-1 py-0.5"
      role="group"
      aria-label="Export"
    >
      <span aria-hidden="true" className="pr-0.5 pl-1.5 font-ui text-xs text-ink-variant">
        ↓
      </span>
      <button
        type="button"
        className={item}
        disabled={busy}
        onClick={onExportPdf}
        aria-label="Export note as PDF"
        title="Export note as PDF"
      >
        {exporting === "pdf" ? "PDF…" : "PDF"}
      </button>
      <button
        type="button"
        className={item}
        disabled={busy}
        onClick={onExportPng}
        aria-label={`Export ${pageLabel} as PNG`}
        title={`Export ${pageLabel} as PNG`}
      >
        {exporting === "png" ? "PNG…" : "PNG"}
      </button>
    </div>
  );
}

function IconBtn({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-sm text-lg text-ink-variant transition hover:bg-paper-low hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30"
    >
      {children}
    </button>
  );
}
