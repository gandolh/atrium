import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link, Navigate } from "@tanstack/react-router";
import type { LatexFile } from "@ebook-reader/shared";

import { useSession } from "../../vendor/ward/ward-auth-react.js";
import { AppHeader } from "../components/AppHeader";
import { BUTTON } from "../components/button-styles";
import { PAGE_TITLE } from "../components/page-frame";
import { ChangedElsewhereBanner } from "../components/ChangedElsewhereBanner";
import { RecoveredBanner } from "../components/RecoveredBanner";
import { ApiError } from "../lib/api-client";
import { useActiveProfileId, useAuthStore } from "../lib/auth";
import { ReaderChunkErrorBoundary } from "../reader/ReaderChunkErrorBoundary";
import { useApplyTheme, useResolvedTheme, type ResolvedTheme } from "../reader/chrome/use-apply-theme";
import { CompileButton, useAutoCompile } from "./CompileButton";
import { ExportMenu } from "./ExportMenu";
import { latexErrorMessage, type LatexText } from "./latex-api";
import type { LatexJumpTarget } from "./jump-target";
import { LatexFileTree } from "./LatexFileTree";
import { basename, formatBytes, isTextPath } from "./latex-paths";
import { LatexPreviewPane } from "./LatexPreviewPane";
import { PublishDialog } from "./PublishDialog";
import { SplitHandle, useSplitShare } from "./SplitHandle";
import type { RevealTarget } from "./SourceEditor";
import {
  latexCompileRunning,
  useCancelLatexProject,
  useCompileLatexProject,
  useCreateLatexFile,
  useDeleteLatexFile,
  useLatexCompileLog,
  useLatexFiles,
  useLatexFileText,
  useLatexPdf,
  useLatexProject,
  useRenameLatexFile,
  useUpdateLatexProject,
  useWriteLatexFile,
} from "./use-latex";
import {
  adoptStash,
  clearStash,
  readStash,
  withoutText,
  writeStash,
  type StashOwner,
  type StashedSource,
} from "../lib/unsaved-stash";

const SourceEditor = lazy(() => import("./SourceEditor").then((m) => ({ default: m.SourceEditor })));

const AUTOSAVE_MS = 900;
const AUTO_COMPILE_IDLE_MS = 2000;
const AUTO_COMPILE_RETRY_MS = 5000;
const DOUBLE_CLICK_MS = 500;

type Pane = "files" | "source" | "preview";
type Draft = { path: string; text: string; opening: number };
type Recovered = { path: string; copy: StashedSource };

/** The stored text that the one on the screen was made from. */
interface Opening {
  path: string;
  text: string;
  version: string | null | undefined;
  /** Sent since the last answer. The server may have stored each of them. */
  unanswered: string[];
}

// A project belongs to one profile. When another one takes over, here or in another tab, the project closes before
// anything of it is asked for again, and what wasn't saved stays in this browser for its owner.
export function LatexEditor({ id }: { id: string }) {
  const profileId = useActiveProfileId();
  const [openedAs] = useState(profileId);
  return profileId === openedAs ? <OpenProject id={id} /> : <Navigate to="/latex" replace />;
}

function OpenProject({ id }: { id: string }) {
  useApplyTheme();
  const theme = useResolvedTheme();

  const project = useLatexProject(id);
  const files = useLatexFiles(id);
  const updateProject = useUpdateLatexProject(id);
  const write = useWriteLatexFile(id);
  const createFile = useCreateLatexFile(id);
  const renameFile = useRenameLatexFile(id);
  const deleteFile = useDeleteLatexFile(id);
  const compile = useCompileLatexProject(id);
  const cancelCompile = useCancelLatexProject(id);
  const compileLog = useLatexCompileLog(id);
  const pdf = useLatexPdf(id);

  const [pane, setPane] = useState<Pane>("source");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const split = useSplitShare();
  const splitRef = useRef<HTMLDivElement>(null);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [reveal, setReveal] = useState<RevealTarget | null>(null);
  const revealNonce = useRef(0);

  const editable = openPath !== null && isTextPath(openPath);
  const text = useLatexFileText(id, editable ? openPath : null);

  const openingRef = useRef<Opening | null>(null);
  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef(draft);
  const setDraft = useCallback((next: Draft | null) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const { mutateAsync: writeFile } = write;

  const session = useSession();
  const accountId = session.status === "signed_in" ? session.user.id : null;
  const profileId = useActiveProfileId();
  const owner = useMemo<StashOwner | null>(
    () => (accountId && profileId ? { accountId, profileId, projectId: id } : null),
    [accountId, profileId, id],
  );
  const ownerRef = useRef(owner);
  useEffect(() => {
    ownerRef.current = owner;
  }, [owner]);
  const [editorId] = useState(() => crypto.randomUUID());
  const keepOnly = useCallback(
    (path: string, copy: StashedSource | undefined) => {
      const who = ownerRef.current;
      if (!who) return;
      if (copy) writeStash(who, path, editorId, copy);
      else clearStash(who, path, editorId);
    },
    [editorId],
  );
  const [recovered, setRecoveredState] = useState<Recovered | null>(null);
  const recoveredRef = useRef(recovered);
  const setRecovered = useCallback((next: Recovered | null) => {
    recoveredRef.current = next;
    setRecoveredState(next);
  }, []);
  const answeredAtRef = useRef(-Infinity);

  const [theirs, setTheirsState] = useState<LatexText | null>(null);
  const theirsRef = useRef(theirs);
  const setTheirs = useCallback((next: LatexText | null) => {
    theirsRef.current = next;
    setTheirsState(next);
  }, []);
  const [leftBehind, setLeftBehind] = useState<string | null>(null);

  const writeQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const queuedRef = useRef<{ opening: Opening; text: string } | null>(null);

  const show = useCallback(
    (path: string, stored: LatexText) => {
      openingRef.current = { path, ...stored, unanswered: [] };
      setDraft({ path, text: stored.text, opening: (draftRef.current?.opening ?? 0) + 1 });
      dirtyRef.current = false;
      setDirty(false);
      setTheirs(null);
      setLeftBehind((left) => (left === path ? null : left));
    },
    [setDraft, setTheirs],
  );

  useEffect(() => {
    if (!editable || !openPath || text.data === undefined) return;
    if (draftRef.current?.path !== openPath) {
      show(openPath, text.data);
      return;
    }
    if (dirtyRef.current || text.data.version === openingRef.current?.version) return;
    show(openPath, text.data);
    const offered = recoveredRef.current;
    if (offered?.path !== openPath) return;
    const copy = withoutText(offered.copy, text.data.text);
    setRecovered(copy ? { path: openPath, copy } : null);
    keepOnly(openPath, copy);
  }, [editable, openPath, text.data, show, setRecovered, keepOnly]);

  const draftPath = draft?.path ?? null;
  const checkedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!owner || draftPath === null || draftPath !== openPath || text.data === undefined) return;
    const checked = JSON.stringify([owner.accountId, owner.profileId, draftPath]);
    if (checkedRef.current === checked) return;
    checkedRef.current = checked;
    const copy = withoutText(readStash(owner, draftPath), text.data.text);
    adoptStash(owner, draftPath, editorId, copy);
    setRecovered(copy ? { path: draftPath, copy } : null);
  }, [owner, draftPath, openPath, text.data, setRecovered, editorId]);

  useEffect(() => {
    if (!dirty || !draft || !owner) return;
    const before = recovered?.path === draft.path ? recovered.copy : undefined;
    writeStash(owner, draft.path, editorId, { text: draft.text, at: Date.now(), before });
  }, [draft, dirty, owner, recovered, editorId]);

  // Nothing is sent once another profile is active: the server would look for the project among that one's.
  const isStillMine = useCallback(() => useAuthStore.getState().activeProfileId === profileId, [profileId]);

  const flush = useCallback((): Promise<boolean> => {
    const pending = draftRef.current;
    const opening = openingRef.current;
    if (!pending || !opening || !dirtyRef.current) return writeQueueRef.current;
    const content = pending.text;
    if (queuedRef.current?.opening === opening && queuedRef.current.text === content) return writeQueueRef.current;
    const queued = { opening, text: content };
    queuedRef.current = queued;
    let isRefused = false;
    const send = async (): Promise<boolean> => {
      for (;;) {
        if (!isStillMine()) return false;
        isRefused = openingRef.current === opening && theirsRef.current !== null;
        if (isRefused) return false;
        const { path, version } = opening;
        const answer = await writeFile({ path, content, madeFrom: version });
        if (answer.ok) {
          opening.version = answer.version;
          opening.text = content;
          opening.unanswered = [];
          if (openingRef.current === opening && draftRef.current?.text === content) {
            dirtyRef.current = false;
            setDirty(false);
            const onOffer = recoveredRef.current;
            keepOnly(path, onOffer?.path === path ? onOffer.copy : undefined);
          }
          return isStillMine();
        }
        if (!isStillMine()) return false;
        // A file that is gone is written again: what was typed has no other place.
        const now = answer.theirs?.version ?? null;
        const isOwn = !answer.theirs || [opening.text, content, ...opening.unanswered].includes(answer.theirs.text);
        if (isOwn && now !== version) {
          opening.version = now;
          continue;
        }
        isRefused = true;
        if (openingRef.current === opening) setTheirs(answer.theirs);
        else setLeftBehind(path);
        return false;
      }
    };
    const run = async (): Promise<boolean> => {
      try {
        return await send();
      } catch {
        opening.unanswered.push(content);
        return false;
      } finally {
        if (queuedRef.current === queued) queuedRef.current = null;
      }
    };
    const next = writeQueueRef.current.then(run);
    writeQueueRef.current = next;
    void next.then(() => {
      if (isRefused && writeQueueRef.current === next) writeQueueRef.current = Promise.resolve(true);
    });
    return next;
  }, [writeFile, isStillMine, setTheirs, keepOnly]);

  const sourceEditedRef = useRef(false);
  const onSourceChange = useCallback(
    (next: string) => {
      sourceEditedRef.current = true;
      const prev = draftRef.current;
      if (prev) setDraft({ ...prev, text: next });
      dirtyRef.current = true;
      setDirty(true);
    },
    [setDraft],
  );

  const isSecondClick = useCallback((): boolean => {
    const now = performance.now();
    if (now - answeredAtRef.current < DOUBLE_CLICK_MS) return true;
    answeredAtRef.current = now;
    return false;
  }, []);

  const takeOffer = useCallback((): Recovered | null => {
    const offer = recoveredRef.current;
    if (!offer || isSecondClick()) return null;
    const next = offer.copy.before;
    setRecovered(next ? { path: offer.path, copy: next } : null);
    return offer;
  }, [setRecovered, isSecondClick]);

  const restoreRecovered = useCallback(() => {
    const offer = takeOffer();
    const current = draftRef.current;
    if (!offer || current?.path !== offer.path) return;
    setDraft({ ...current, text: offer.copy.text });
    dirtyRef.current = true;
    setDirty(true);
  }, [setDraft, takeOffer]);

  const discardRecovered = useCallback(() => {
    const offer = takeOffer();
    if (offer) keepOnly(offer.path, offer.copy.before);
  }, [takeOffer, keepOnly]);

  const setAside = useCallback(
    (path: string, copy: Pick<StashedSource, "text" | "replaced">): StashedSource => {
      const onOffer = recoveredRef.current;
      const kept = { ...copy, at: Date.now(), before: onOffer?.path === path ? onOffer.copy : undefined };
      setRecovered({ path, copy: kept });
      return kept;
    },
    [setRecovered],
  );

  const { refetch: readText } = text;
  const loadTheirs = useCallback(() => {
    const stored = theirsRef.current;
    const mine = draftRef.current;
    if (!stored || !mine || isSecondClick()) return;
    keepOnly(mine.path, setAside(mine.path, { text: mine.text }));
    show(mine.path, stored);
    void readText({ cancelRefetch: false });
  }, [isSecondClick, setAside, show, readText, keepOnly]);

  const keepMine = useCallback(() => {
    const stored = theirsRef.current;
    const opening = openingRef.current;
    if (!stored || !opening || isSecondClick()) return;
    setAside(opening.path, { text: stored.text, replaced: true });
    opening.text = stored.text;
    opening.version = stored.version;
    setTheirs(null);
    void flush();
  }, [isSecondClick, setAside, setTheirs, flush]);

  const { refetch: readFiles } = files;
  useEffect(() => {
    const onFocus = () => {
      void readFiles({ cancelRefetch: false });
      if (editable && !dirtyRef.current) void readText({ cancelRefetch: false });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [editable, readFiles, readText]);

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void flush(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [draft, dirty, flush]);

  useEffect(() => {
    const onHide = () => void flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [flush]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "s" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      void flush();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flush]);

  const openFile = useCallback(
    (path: string) => {
      void flush();
      setOpenPath(path);
      setPane("source");
    },
    [flush],
  );

  const jumpTo = useCallback(
    (target: LatexJumpTarget) => {
      void flush();
      setOpenPath(target.file);
      setPane("source");
      revealNonce.current += 1;
      setReveal({ ...target, nonce: revealNonce.current });
    },
    [flush],
  );
  const [autoCompile, setAutoCompile] = useAutoCompile();
  const compiling = latexCompileRunning(project.data) || compile.isPending;
  const compilingRef = useRef(compiling);
  const { mutate: runCompile, reset: resetCompile } = compile;
  const [autoRun, setAutoRun] = useState(false);
  const [notificationsOpenSignal, setNotificationsOpenSignal] = useState(0);
  const followUpRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAutoRetry = useCallback(() => {
    if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
  }, []);

  const startAuto = useCallback(
    function start(isRetry: boolean) {
      if (compilingRef.current) {
        followUpRef.current = true;
        return;
      }
      setAutoRun(true);
      sourceEditedRef.current = false;
      void flush().then((saved) => {
        if (!saved) return;
        runCompile(undefined, {
          onError: (error) => {
            if (!(error instanceof ApiError) || error.status !== 409) return;
            resetCompile();
            if (isRetry) return;
            clearAutoRetry();
            retryTimerRef.current = setTimeout(() => start(true), AUTO_COMPILE_RETRY_MS);
          },
        });
      });
    },
    [flush, runCompile, resetCompile, clearAutoRetry],
  );

  useEffect(() => {
    if (!autoCompile) {
      followUpRef.current = false;
      clearAutoRetry();
      return;
    }
    if (!sourceEditedRef.current) return;
    const timer = setTimeout(() => {
      if (!sourceEditedRef.current) return;
      sourceEditedRef.current = false;
      startAuto(false);
    }, AUTO_COMPILE_IDLE_MS);
    return () => clearTimeout(timer);
  }, [draft, autoCompile, clearAutoRetry, startAuto]);

  useEffect(() => clearAutoRetry, [clearAutoRetry]);

  useEffect(() => {
    const ended = compilingRef.current && !compiling;
    compilingRef.current = compiling;
    if (ended && followUpRef.current) {
      followUpRef.current = false;
      startAuto(false);
    }
  }, [compiling, startAuto]);

  const onCompile = useCallback(() => {
    followUpRef.current = false;
    sourceEditedRef.current = false;
    clearAutoRetry();
    void flush().then((saved) => {
      if (!saved) return;
      setAutoRun(false);
      compile.mutate(undefined, {
        onSuccess: (result) => {
          if (result.status === "failed") setNotificationsOpenSignal((n) => n + 1);
        },
      });
    });
  }, [flush, compile, clearAutoRetry]);

  const onCancelCompile = useCallback(() => {
    if (cancelCompile.isPending) return;
    followUpRef.current = false;
    cancelCompile.mutate();
  }, [cancelCompile]);

  const fileList = files.data;
  const entrypoint = project.data?.entrypoint ?? "main.tex";
  const pickDefault = useCallback(
    (candidates: readonly LatexFile[]): string | null =>
      (candidates.find((f) => f.path === entrypoint) ?? candidates.find((f) => isTextPath(f.path)) ?? candidates[0])
        ?.path ?? null,
    [entrypoint],
  );
  if (openPath === null && fileList && fileList.length > 0) setOpenPath(pickDefault(fileList));

  const [editedTitle, setTitle] = useState<string | null>(null);
  const savedTitle = project.data?.title;
  const title = editedTitle ?? savedTitle ?? "";
  const { mutate: saveProject } = updateProject;
  useEffect(() => {
    if (editedTitle === null || savedTitle === undefined) return;
    const next = editedTitle.trim() || "Untitled project";
    if (next === savedTitle) return;
    const timer = setTimeout(() => saveProject({ title: next }), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [editedTitle, savedTitle, saveProject]);

  const treeBusy = renameFile.isPending || deleteFile.isPending;

  const onCreate = useCallback(
    (path: string) => {
      void flush();
      createFile.mutate(path, {
        onSuccess: ({ file }) => {
          setOpenPath(file.path);
          setPane("source");
        },
      });
    },
    [flush, createFile],
  );

  const onRename = useCallback(
    (from: string, to: string) => {
      void flush().then(() => {
        renameFile.mutate(
          { from, to },
          {
            onSuccess: (file) => {
              const who = ownerRef.current;
              const onOffer = recoveredRef.current;
              const mine = draftRef.current?.path === from ? draftRef.current.text : null;
              let kept = (who && readStash(who, from)) ?? (onOffer?.path === from ? onOffer.copy : undefined);
              if (mine !== null) kept = withoutText(kept, mine);
              if (onOffer?.path === from) setRecovered(kept ? { path: file.path, copy: kept } : null);
              if (who) adoptStash(who, from, editorId, undefined);
              if (kept) keepOnly(file.path, kept);
              const prev = draftRef.current;
              if (prev?.path === from) setDraft({ ...prev, path: file.path });
              if (openingRef.current?.path === from) openingRef.current.path = file.path;
              setOpenPath((open) => (open === from ? file.path : open));
            },
          },
        );
      });
    },
    [flush, renameFile, setDraft, setRecovered, keepOnly, editorId],
  );

  const onDelete = useCallback(
    (path: string) => {
      if (draftRef.current?.path === path) {
        dirtyRef.current = false;
        setDirty(false);
        queuedRef.current = null;
      }
      void writeQueueRef.current.then(() => {
        deleteFile.mutate(path, {
          onSuccess: () => {
            if (ownerRef.current) adoptStash(ownerRef.current, path, editorId, undefined);
            if (draftRef.current?.path === path) {
              dirtyRef.current = false;
              setDirty(false);
              setDraft(null);
              setTheirs(null);
            }
            setOpenPath((open) =>
              open === path ? pickDefault((fileList ?? []).filter((f) => f.path !== path)) : open,
            );
          },
        });
      });
    },
    [deleteFile, fileList, pickDefault, setDraft, setTheirs, editorId],
  );

  const onSetEntrypoint = useCallback((path: string) => updateProject.mutate({ entrypoint: path }), [updateProject]);

  const quietCompileError =
    autoRun && compile.error instanceof ApiError && compile.error.status === 409 ? null : compile.error;
  const actionError =
    write.error ??
    createFile.error ??
    renameFile.error ??
    deleteFile.error ??
    updateProject.error ??
    quietCompileError ??
    cancelCompile.error ??
    null;
  const alertText = actionError
    ? latexErrorMessage(actionError)
    : leftBehind &&
      `${basename(leftBehind)} was changed somewhere else before your last lines in it were saved. Open it to get them back.`;
  const dismissError = useCallback(() => {
    setLeftBehind(null);
    write.reset();
    createFile.reset();
    renameFile.reset();
    deleteFile.reset();
    updateProject.reset();
    compile.reset();
    cancelCompile.reset();
  }, [write, createFile, renameFile, deleteFile, updateProject, compile, cancelCompile]);

  const openFileRow = useMemo(() => fileList?.find((f) => f.path === openPath) ?? null, [fileList, openPath]);

  if (!project.data) {
    if (!project.isError) {
      return (
        <Shell>
          <p className="text-ink-variant">Opening project…</p>
        </Shell>
      );
    }
    const gone = project.error instanceof ApiError && project.error.status === 404;
    return (
      <Shell>
        <h1 className={PAGE_TITLE}>{gone ? "Project not found" : "The server didn't answer"}</h1>
        <p className="max-w-md text-ink-variant">
          {gone ? "It may have been deleted, or it belongs to another profile." : "This project couldn't be loaded."}
        </p>
        <div className="flex flex-wrap gap-2">
          {!gone && (
            <button type="button" onClick={() => void project.refetch()} className={BUTTON}>
              Try again
            </button>
          )}
          <Link to="/latex" className={BUTTON}>
            All projects
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-var(--dock-height,0px)-var(--bar-offset,0px))] flex-col bg-reader-bg text-ink">
      <div className="flex shrink-0 flex-col border-b border-line-soft/50 bg-paper/95 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-page py-2.5">
          <Link
            to="/latex"
            className="rounded-card px-1 py-1 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            ← LaTeX
          </Link>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Project title"
            placeholder="Untitled project"
            className="min-w-28 flex-1 rounded-card bg-transparent px-1 font-display text-lg font-semibold text-ink outline-none focus:bg-paper-low"
          />
          <SaveState
            open={draft !== null}
            dirty={dirty}
            saving={write.isPending}
            failed={write.isError || theirs !== null}
            savedAt={openFileRow?.updatedAt}
          />

          <CompileButton
            pending={compiling}
            cancelling={cancelCompile.isPending}
            hasPdf={Boolean(pdf.data)}
            autoCompile={autoCompile}
            onAutoCompileChange={setAutoCompile}
            onCompile={onCompile}
            onCancel={onCancelCompile}
          />

          <ExportMenu
            projectId={id}
            title={title.trim() || "Untitled project"}
            hasPdf={Boolean(pdf.data)}
            beforeSource={flush}
            onSaveToGallery={() => setGalleryOpen(true)}
          />

          <PublishDialog
            open={galleryOpen}
            onOpenChange={setGalleryOpen}
            projectId={id}
            projectTitle={title.trim() || "Untitled project"}
            publishedBookId={project.data.publishedBookId}
            flush={flush}
            onJump={jumpTo}
          />
        </div>

        <nav aria-label="Editor panes" className="flex gap-1 px-page pb-1 md:hidden">
          <PaneTab active={pane === "files"} onClick={() => setPane("files")}>
            Files
          </PaneTab>
          <PaneTab active={pane === "source"} onClick={() => setPane("source")}>
            Source
          </PaneTab>
          <PaneTab active={pane === "preview"} onClick={() => setPane("preview")}>
            Preview
          </PaneTab>
        </nav>
      </div>

      {alertText && (
        <div
          role="alert"
          className="flex shrink-0 items-start gap-3 border-b border-line-soft/50 bg-danger-soft px-page py-2"
        >
          <p className="flex-1 font-ui text-sm text-ink">{alertText}</p>
          <button
            type="button"
            onClick={dismissError}
            className="rounded-card px-2 py-0.5 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Dismiss
          </button>
        </div>
      )}

      {theirs && draftPath !== null && draftPath === openPath && (
        <ChangedElsewhereBanner
          subject={basename(draftPath)}
          onLoad={loadTheirs}
          onKeep={keepMine}
          className="border-b border-line-soft/50 px-page"
        />
      )}

      {recovered && recovered.path === openPath && !theirs && (
        <RecoveredBanner
          subject={basename(recovered.path)}
          at={recovered.copy.at}
          replaced={recovered.copy.replaced}
          onRestore={restoreRecovered}
          onDiscard={discardRecovered}
          className="border-b border-line-soft/50 px-page"
        />
      )}

      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Project files"
          className={`min-h-0 w-full shrink-0 bg-paper md:block md:w-60 md:border-r md:border-line-soft/60 ${
            pane === "files" ? "block" : "hidden"
          }`}
        >
          {files.isLoading ? (
            <p className="px-3 py-4 font-ui text-xs text-ink-variant">Loading files…</p>
          ) : files.isError && !files.data ? (
            <p className="px-3 py-4 font-ui text-xs text-ink-variant">
              {latexErrorMessage(files.error, "Couldn't load this project's files.")}
            </p>
          ) : (
            <LatexFileTree
              files={files.data ?? []}
              openPath={openPath}
              entrypoint={project.data.entrypoint}
              busy={treeBusy}
              onOpen={openFile}
              onCreate={onCreate}
              onRename={onRename}
              onDelete={onDelete}
              onSetEntrypoint={onSetEntrypoint}
            />
          )}
        </aside>

        <div ref={splitRef} style={{ "--split": split.share } as CSSProperties} className="flex min-h-0 min-w-0 flex-1">
          <section
            aria-label="Source"
            className={`min-h-0 w-full min-w-0 flex-col bg-paper-raised md:flex md:shrink-0 md:grow-0 md:basis-[calc(100%*var(--split)/100)] ${
              pane === "source" ? "flex" : "hidden"
            }`}
          >
            <SourcePane
              docKey={openPath}
              draft={draft}
              editable={editable}
              loading={text.isLoading}
              error={text.error}
              sizeBytes={openFileRow?.sizeBytes ?? 0}
              theme={theme}
              reveal={reveal}
              onChange={onSourceChange}
            />
          </section>

          <SplitHandle share={split.share} onChange={split.set} onReset={split.reset} containerRef={splitRef} />
          <section
            aria-label="Preview"
            className={`min-h-0 w-full min-w-0 flex-col bg-paper-low md:flex md:flex-1 ${
              pane === "preview" ? "flex" : "hidden"
            }`}
          >
            <LatexPreviewPane
              pdfFile={pdf.data ?? null}
              pdfLoading={pdf.isLoading}
              compiling={compile.isPending}
              result={compileLog.data}
              resultLoading={compileLog.isLoading}
              onJump={jumpTo}
              openSignal={notificationsOpenSignal}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

function SourcePane({
  docKey,
  draft,
  editable,
  loading,
  error,
  sizeBytes,
  theme,
  reveal,
  onChange,
}: {
  docKey: string | null;
  draft: Draft | null;
  editable: boolean;
  loading: boolean;
  error: unknown;
  sizeBytes: number;
  theme: ResolvedTheme;
  reveal: RevealTarget | null;
  onChange: (next: string) => void;
}) {
  if (!docKey) {
    return <PaneNotice title="Nothing open">Pick a file from the tree to start editing.</PaneNotice>;
  }
  if (!editable) {
    return (
      <PaneNotice title={basename(docKey)}>
        {formatBytes(sizeBytes)} · figures and other binaries live in the project but are not edited here. Rename or
        delete it from the tree, or reference it from your source.
      </PaneNotice>
    );
  }
  if (error && draft?.path !== docKey) {
    return (
      <PaneNotice title="Couldn't open that file">{latexErrorMessage(error, "The file could not be read.")}</PaneNotice>
    );
  }
  if (loading || !draft || draft.path !== docKey) {
    return <PaneNotice title={basename(docKey)}>Loading…</PaneNotice>;
  }

  return (
    <ReaderChunkErrorBoundary
      fallback={(retry) => (
        <PaneNotice title="The editor didn't load">
          <button
            type="button"
            onClick={retry}
            className="rounded-card border border-line-soft px-3 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Reload
          </button>
        </PaneNotice>
      )}
    >
      <Suspense fallback={<PaneNotice title={basename(docKey)}>Loading the editor…</PaneNotice>}>
        <SourceEditor
          docKey={docKey}
          opening={draft.opening}
          value={draft.text}
          onChange={onChange}
          theme={theme}
          reveal={reveal}
          label={`${docKey} source`}
        />
      </Suspense>
    </ReaderChunkErrorBoundary>
  );
}

function PaneNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      <p className="max-w-sm font-ui text-sm text-ink-variant">{children}</p>
    </div>
  );
}

function SaveState({
  open,
  dirty,
  saving,
  failed,
  savedAt,
}: {
  open: boolean;
  dirty: boolean;
  saving: boolean;
  failed: boolean;
  savedAt: string | undefined;
}) {
  if (!open) return null;
  const moment = savedAt ? formatSavedAt(savedAt) : "";
  const saved = moment ? `Saved ${moment}` : "Saved";
  const label = failed ? "Not saved" : saving ? "Saving…" : dirty ? "Unsaved changes" : saved;
  return <span className={`shrink-0 font-ui text-xs ${failed ? "text-danger" : "text-ink-variant"}`}>{label}</span>;
}

function formatSavedAt(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const sameYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PaneTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={`rounded-t-card border-b-2 px-3 py-1.5 font-ui text-sm transition-colors duration-200 ease-paper focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${
        active
          ? "border-b-accent font-semibold text-ink"
          : "border-b-transparent font-medium text-ink-variant hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-[calc(100dvh-var(--dock-height,0px))] flex-1 flex-col gap-3 px-4 pt-4 pb-4 text-ink min-[821px]:px-6">
      <AppHeader />
      {children}
    </main>
  );
}
