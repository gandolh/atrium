import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import type { Note, NotePage } from "@ebook-reader/shared";

import { useSession } from "../../vendor/ward/ward-auth-react.js";
import { BUTTON } from "../components/button-styles";
import { ChangedElsewhereBanner } from "../components/ChangedElsewhereBanner";
import { RecoveredBanner } from "../components/RecoveredBanner";
import { useActiveProfileId } from "../lib/auth";
import { usePrefersReducedMotion } from "../lib/motion";
import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import {
  clearNoteStash,
  discardNoteStash,
  noteCopy,
  readOtherNoteStashes,
  writeNoteStash,
  type NoteCopy,
  type NoteStashOwner,
} from "../lib/unsaved-stash";
import { BLANK_PAGE, NewPageBanner, NoteSheet, NoteToolbar, downloadPagePng, useNoteKit } from "../note-kit";
import { fetchNotePdf } from "./notes-api";
import { sameNote, type NoteDraft } from "./same-note";
import { SaveButton } from "./SaveButton";
import { useNote, useNoteAutosave, useNoteNews } from "./use-notes";

const CUSTOM_COLOR_KEY = "atrium.note-custom-colour";
const WRITING_ASSIST_KEY = "atrium.note-writing-assist";
const DOUBLE_CLICK_MS = 500;

function readCustomColor(): string | null {
  try {
    const stored = localStorage.getItem(CUSTOM_COLOR_KEY);
    return stored && /^#[0-9a-f]{6}$/i.test(stored) ? stored.toLowerCase() : null;
  } catch {
    return null;
  }
}

function readWritingAssist(): boolean {
  try {
    return localStorage.getItem(WRITING_ASSIST_KEY) === "on";
  } catch {
    return false;
  }
}

function withAPage<T extends NoteDraft>(note: T): T {
  return note.pages.length ? note : { ...note, pages: [BLANK_PAGE] };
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

// A note belongs to one profile. When another one takes over, here or in another tab, the note closes before anything
// of it is asked for again, and what wasn't saved stays in this browser for its owner.
export function NoteEditor({ id }: { id: string }) {
  const profileId = useActiveProfileId();
  const [openedAs] = useState(profileId);
  return profileId === openedAs ? <OpenNote id={id} /> : <Navigate to="/notes" replace />;
}

function OpenNote({ id }: { id: string }) {
  useApplyTheme();
  const navigate = useNavigate();
  const query = useNote(id);
  const [seeded, setSeeded] = useState<Note | null>(null);
  const {
    status: saveStatus,
    saving,
    dirty,
    savedAt,
    theirs,
    track,
    markDirty,
    isDirty,
    save,
    canTake,
    startFrom,
    saveOverTheirs,
    isStored,
  } = useNoteAutosave(id, seeded);
  const [title, setTitle] = useState("");
  const [pages, setPages] = useState<NotePage[]>([]);

  const [customColor, setCustomColor] = useState<string | null>(readCustomColor);
  const rememberCustomColor = useCallback((hex: string) => {
    setCustomColor(hex);
    try {
      localStorage.setItem(CUSTOM_COLOR_KEY, hex);
    } catch {
      return;
    }
  }, []);

  const [writingAssist, setWritingAssist] = useState(readWritingAssist);
  const rememberWritingAssist = useCallback((on: boolean) => {
    setWritingAssist(on);
    try {
      localStorage.setItem(WRITING_ASSIST_KEY, on ? "on" : "off");
    } catch {
      return;
    }
  }, []);

  const kit = useNoteKit({
    pages,
    onPagesChange: setPages,
    writingAssist,
    onWritingAssistChange: rememberWritingAssist,
  });
  const { page, pageIndex, replacePages, loadPages } = kit;

  const [exporting, setExporting] = useState<null | "pdf" | "png">(null);
  const [exportError, setExportError] = useState<string | null>(null);

  if (query.data && seeded === null) {
    const first = withAPage(query.data);
    setSeeded(first);
    setTitle(first.title);
    setPages(first.pages);
  }
  const loaded = seeded !== null;

  const session = useSession();
  const accountId = session.status === "signed_in" ? session.user.id : null;
  const profileId = useActiveProfileId();
  const owner = useMemo<NoteStashOwner | null>(
    () => (accountId && profileId ? { accountId, profileId, noteId: id } : null),
    [accountId, profileId, id],
  );
  const ownerRef = useRef(owner);
  useEffect(() => {
    if (owner) ownerRef.current = owner;
  }, [owner]);
  const [firstEditorId] = useState(() => crypto.randomUUID());
  const editorIdRef = useRef<string>(firstEditorId);
  const [offers, setOffers] = useState<NoteCopy[]>([]);
  const recovered = offers[0] ?? null;
  const restoredRef = useRef<NoteCopy | null>(null);
  const answeredAtRef = useRef(-Infinity);
  const latestRef = useRef({ title, pages });
  useEffect(() => {
    latestRef.current = { title, pages };
  }, [title, pages]);

  useEffect(() => {
    if (!owner || !seeded) return;
    let cancelled = false;
    void readOtherNoteStashes(owner, editorIdRef.current).then((copies) => {
      if (cancelled) return;
      const isSaved = (copy: NoteCopy) => sameNote(copy, seeded) || isStored(copy);
      for (const copy of copies) if (isSaved(copy)) void discardNoteStash(copy);
      setOffers(copies.filter((copy) => !isSaved(copy)));
    });
    return () => {
      cancelled = true;
    };
  }, [owner, seeded, isStored]);

  const keepCopy = useCallback((): NoteCopy | null => {
    const who = ownerRef.current;
    if (!who || !isDirty()) return null;
    const mine = noteCopy(who, editorIdRef.current, latestRef.current);
    const restored = restoredRef.current;
    void writeNoteStash(mine).then((kept) => {
      if (!kept || !restored) return;
      if (restoredRef.current === restored) restoredRef.current = null;
      void discardNoteStash(restored);
    });
    return mine;
  }, [isDirty]);

  const dropCopy = useCallback(() => {
    const who = ownerRef.current;
    if (who && !isDirty()) void clearNoteStash(who, editorIdRef.current);
  }, [isDirty]);

  useEffect(() => {
    if (!dirty) dropCopy();
  }, [dirty, dropCopy]);

  useEffect(() => {
    if (theirs) keepCopy();
  }, [theirs, keepCopy]);

  const saveWithCopy = useCallback(
    (options?: { force?: boolean }): Promise<Note | null> => {
      keepCopy();
      const run = save(options);
      run.then(dropCopy, () => undefined);
      return run;
    },
    [keepCopy, dropCopy, save],
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxWaitRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveNow = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (maxWaitRef.current) clearTimeout(maxWaitRef.current);
    debounceRef.current = null;
    maxWaitRef.current = null;
    saveWithCopy({ force: true }).catch(() => undefined);
  }, [saveWithCopy]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!event.repeat) saveNow();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveNow]);

  const isSecondClick = (): boolean => {
    const now = performance.now();
    if (now - answeredAtRef.current < DOUBLE_CLICK_MS) return true;
    answeredAtRef.current = now;
    return false;
  };

  const takeOffer = (): NoteCopy | null => {
    if (!recovered || isSecondClick()) return null;
    setOffers((all) => all.filter((copy) => copy !== recovered));
    return recovered;
  };

  const restoreRecovered = () => {
    const copy = takeOffer();
    if (!copy) return;
    restoredRef.current = copy;
    replacePages(copy.pages.length ? copy.pages : [BLANK_PAGE]);
    setTitle(copy.title);
  };

  const discardRecovered = () => {
    const copy = takeOffer();
    if (copy) void discardNoteStash(copy);
  };

  track({ title, pages });

  const markedRef = useRef<NoteDraft | null>(null);
  useEffect(() => {
    if (!seeded) return;
    const marked = markedRef.current ?? seeded;
    if (marked.title === title && marked.pages === pages) return;
    markedRef.current = { title, pages };
    markDirty();
    const fire = () => {
      if (maxWaitRef.current) clearTimeout(maxWaitRef.current);
      maxWaitRef.current = null;
      saveWithCopy().catch(() => undefined);
    };
    maxWaitRef.current ??= setTimeout(fire, 5000);
    const t = setTimeout(fire, 900);
    debounceRef.current = t;
    return () => clearTimeout(t);
  }, [title, pages, seeded, markDirty, saveWithCopy]);

  const show = useCallback(
    (note: Note) => {
      const next = withAPage(note);
      markedRef.current = next;
      startFrom(note);
      setTitle(next.title);
      loadPages(next.pages);
    },
    [startFrom, loadPages],
  );

  const takeNewer = useCallback(
    (note: Note) => {
      if (!canTake(note)) return;
      show(note);
      setOffers((all) => all.filter((copy) => !sameNote(copy, note)));
    },
    [canTake, show],
  );
  useNoteNews(id, takeNewer);

  const { refetch } = query;
  useEffect(() => {
    const onFocus = () => {
      if (!isDirty()) void refetch({ cancelRefetch: false });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isDirty, refetch]);

  const loadTheirs = () => {
    if (!theirs || isSecondClick()) return;
    const mine = keepCopy();
    if (!mine) return;
    editorIdRef.current = crypto.randomUUID();
    setOffers((all) => [mine, ...all]);
    show(theirs);
    void refetch();
  };

  const keepMine = () => {
    if (!theirs || isSecondClick()) return;
    saveOverTheirs();
    saveNow();
  };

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

  if (!loaded && !query.isError) {
    return (
      <main className="grid min-h-[calc(100vh-var(--dock-height,0px))] place-items-center bg-reader-bg text-ink">
        <p className="text-ink-variant">Opening note…</p>
      </main>
    );
  }
  if (!loaded) {
    return (
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12 text-ink">
        <h1 className="font-display text-2xl font-semibold">Couldn't open this note</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void query.refetch()} className={BUTTON}>
            Try again
          </button>
          <Link to="/notes" className={BUTTON}>
            Back to notes
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] flex-col bg-reader-bg text-ink">
      <div className="sticky top-0 z-sticky flex flex-col border-b border-line-soft/50 bg-paper/95 backdrop-blur-sm">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 min-[821px]:flex-nowrap">
          <button
            type="button"
            onClick={() => void navigate({ to: "/notes" })}
            className="grid min-h-11 items-center rounded-sm px-2 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent md:min-h-0 md:py-1"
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
          <div className="flex w-full flex-wrap items-center gap-1 max-[380px]:gap-x-0 min-[821px]:w-auto min-[821px]:flex-nowrap">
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
            <div className="ml-auto flex items-center gap-2 max-[380px]:contents">
              <SaveButton status={saveStatus} saving={saving} dirty={dirty} savedAt={savedAt} onSave={saveNow} />
            </div>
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

        {theirs && (
          <ChangedElsewhereBanner
            subject="This note"
            onLoad={loadTheirs}
            onKeep={keepMine}
            className="border-y border-line-soft/50 px-4"
          />
        )}

        {recovered && !theirs && (
          <RecoveredBanner
            subject="this note"
            at={recovered.at}
            onRestore={restoreRecovered}
            onDiscard={discardRecovered}
            className="border-y border-line-soft/50 px-4"
          />
        )}

        <NoteToolbar kit={kit} customColor={customColor} onCustomColorChange={rememberCustomColor} />
      </div>

      <div className="flex flex-1 justify-center overflow-auto bg-paper-low px-4 py-6">
        <div className="flex h-fit w-full max-w-3xl flex-col gap-3">
          <NoteSheet kit={kit} />
          <NewPageBanner kit={kit} />
        </div>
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
  const item = `h-11 rounded-chip px-2 md:h-auto md:py-1 font-ui text-xs font-medium text-ink-variant hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent ${
    reducedMotion ? "" : "transition"
  }`;
  return (
    <div
      className="ml-1 flex items-center gap-0.5 rounded-chip bg-paper-low px-1 md:py-0.5"
      role="group"
      aria-label="Export"
    >
      <span aria-hidden="true" className="hidden pr-0.5 pl-1.5 font-ui text-xs text-ink-variant md:inline">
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
      className="grid h-11 w-11 place-items-center rounded-sm text-lg text-ink-variant transition hover:bg-paper-low hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30 md:h-9 md:w-9"
    >
      {children}
    </button>
  );
}
