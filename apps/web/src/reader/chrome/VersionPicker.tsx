import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Format, LibraryBook } from "@ebook-reader/shared";

import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../../components/ui/Popover";
import { ApiError } from "../../lib/api-client";
import { versionToOpen } from "../../lib/document-version";
import { fetchBookById, fetchBookFile, fetchBookVersions } from "../../lib/library-api";
import { useBookVersions, useDeleteBookVersion } from "../../lib/use-library";
import { useReaderStore, type ReaderLocation } from "../../store/reader-store";
import { useChromeHold } from "./use-auto-hide-chrome";
import { MOTION_MS } from "../../lib/motion";

export function VersionPicker({ book }: { book: LibraryBook }) {
  const chromeVisible = useReaderStore((s) => s.chromeVisible);
  const loadedVersionId = useReaderStore((s) => s.loadedVersionId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const versionsQuery = useBookVersions(book.id, book.source === "latex");
  const deleteVersion = useDeleteBookVersion(book.id);

  const [open, setOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  useChromeHold(open);

  // The server keeps one place, so the way back to a version that was open just now is remembered here.
  const leftAt = useRef(new Map<string, ReaderLocation>());
  const {
    mutate: openVersion,
    variables: opening,
    isPending: switching,
    isError: switchFailed,
    reset: clearSwitchError,
  } = useMutation({
    meta: { handlesError: true },
    mutationFn: async (versionId: string) => {
      const [file, onServer, { currentVersionId }] = await Promise.all([
        fetchBookFile(book, undefined, versionId),
        fetchBookById(book.id),
        fetchBookVersions(book.id),
      ]);
      const { currentLocation, loadedVersionId, loadedProfileId, setLoadedBook } = useReaderStore.getState();
      if (loadedVersionId) leftAt.current.set(loadedVersionId, currentLocation);
      const saved = versionId === currentVersionId ? pageFromLocator(onServer.locator) : null;
      const page = leftAt.current.get(versionId) ?? saved;
      setLoadedBook(file, book.format as Format, book.id, loadedProfileId, page, versionId);
    },
  });
  const busyId = deletingId ?? (switching ? (opening ?? null) : null);
  const actionError = deleteError ?? (switchFailed ? "Couldn't open that version." : null);

  const data = versionsQuery.data;
  if (!data) return null;
  if (data.versions.length <= 1 && !open) return null;

  const activeId = loadedVersionId;

  const onSelect = (versionId: string) => {
    if (versionId === activeId || busyId) return;
    setOpen(false);
    setDeleteError(null);
    openVersion(versionId);
  };

  const onConfirmDelete = async (versionId: string) => {
    const current = versionsQuery.data;
    if (!current) return;
    const isLast = current.versions.length === 1;
    const deletingActive = versionId === activeId;
    setDeletingId(versionId);
    setDeleteError(null);
    clearSwitchError();
    try {
      await deleteVersion.mutateAsync(versionId);
      if (isLast) {
        void queryClient.invalidateQueries({ queryKey: ["library"] });
        setOpen(false);
        void navigate({ to: "/" });
        return;
      }
      setConfirmingId(null);
      if (deletingActive) {
        const refreshed = await versionsQuery.refetch();
        if (refreshed.data) {
          const nextId = versionToOpen(refreshed.data);
          if (nextId !== null) openVersion(nextId);
        }
      }
    } catch (err) {
      setDeleteError(libraryErrorMessage(err, "Couldn't delete that version."));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className={`pointer-events-none fixed top-2.5 right-3 z-sticky transition-opacity ease-paper motion-reduce:transition-none sm:top-3 sm:right-5 ${
        chromeVisible ? "opacity-100" : "opacity-0"
      }`}
      style={{ transitionDuration: `${chromeVisible ? MOTION_MS.chromeIn : MOTION_MS.chromeOut}ms` }}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className={`pointer-events-auto flex items-center gap-1.5 rounded-card border border-reader-border/70 bg-reader-surface/90 px-2.5 py-1 font-ui text-xs text-reader-fg/75 shadow-l1 backdrop-blur-sm transition hover:text-reader-fg focus-visible:outline-2 focus-visible:outline-reader-accent ${
            chromeVisible ? "" : "pointer-events-none"
          }`}
          aria-label="Choose a version"
        >
          <span className="tabular-nums">Version {data.versions.find((v) => v.id === activeId)?.versionNo ?? "…"}</span>
          <ChevronIcon open={open} />
        </PopoverTrigger>
        <PopoverPopup
          align="end"
          className="w-80 rounded-card border border-reader-border bg-reader-bg p-3 text-reader-fg shadow-float transition data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none"
        >
          <PopoverTitle className="mb-2 px-1 font-ui text-micro font-semibold text-reader-fg/80 ">
            Versions
          </PopoverTitle>
          <ul className="flex flex-col gap-0.5">
            {data.versions.map((version) => (
              <VersionRow
                key={version.id}
                versionNo={version.versionNo}
                publishedAt={version.publishedAt}
                active={version.id === activeId}
                busy={busyId === version.id}
                confirming={confirmingId === version.id}
                onSelect={() => onSelect(version.id)}
                onRequestDelete={() => {
                  setDeleteError(null);
                  clearSwitchError();
                  setConfirmingId(version.id);
                }}
                onCancelDelete={() => setConfirmingId(null)}
                onConfirmDelete={() => void onConfirmDelete(version.id)}
              />
            ))}
          </ul>
          {actionError && (
            <p role="alert" className="mt-2 px-1 font-ui text-xs text-danger">
              {actionError}
            </p>
          )}
        </PopoverPopup>
      </Popover>
    </div>
  );
}

function pageFromLocator(locator: string | null): number | null {
  if (!locator) return null;
  const page = Number(locator);
  return Number.isFinite(page) && page >= 1 ? page : null;
}

function libraryErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.body && typeof err.body === "object" && "error" in err.body) {
    const message = (err.body as { error?: unknown }).error;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return fallback;
}

function VersionRow({
  versionNo,
  publishedAt,
  active,
  busy,
  confirming,
  onSelect,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  versionNo: number;
  publishedAt: string;
  active: boolean;
  busy: boolean;
  confirming: boolean;
  onSelect: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  return (
    <li className="flex items-center gap-1 rounded-card px-1 py-1 transition hover:bg-reader-surface">
      <button
        type="button"
        onClick={onSelect}
        disabled={active || busy}
        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-card px-1.5 py-1 text-left disabled:cursor-default"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? "bg-reader-accent" : "bg-transparent"}`}
          />
          <span
            className={`font-ui text-sm tabular-nums ${active ? "font-semibold text-reader-fg" : "text-reader-fg/85"}`}
          >
            Version {versionNo}
          </span>
        </span>
        <span className="shrink-0 font-ui text-xs text-reader-fg/80 tabular-nums">
          {formatVersionDate(publishedAt)}
        </span>
      </button>

      {confirming ? (
        <span className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onConfirmDelete}
            disabled={busy}
            className="rounded-card px-1.5 py-1 font-ui text-micro font-semibold text-danger transition hover:opacity-80 focus-visible:outline-2 focus-visible:outline-reader-accent"
          >
            Delete?
          </button>
          <button
            type="button"
            onClick={onCancelDelete}
            disabled={busy}
            className="rounded-card px-1.5 py-1 font-ui text-micro text-reader-fg/80 transition hover:text-reader-fg focus-visible:outline-2 focus-visible:outline-reader-accent"
          >
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          aria-label={`Delete version ${versionNo}`}
          onClick={onRequestDelete}
          disabled={busy}
          className="shrink-0 rounded-card p-1.5 text-reader-fg/80 transition hover:text-danger focus-visible:outline-2 focus-visible:outline-reader-accent disabled:opacity-30"
        >
          <TrashIcon />
        </button>
      )}
    </li>
  );
}

const versionDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatVersionDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : versionDateFormatter.format(date);
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={`h-3 w-3 shrink-0 transition-transform duration-200 ease-paper motion-reduce:transition-none ${
        open ? "rotate-180" : ""
      }`}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 11v6M14 11v6" />
    </svg>
  );
}
