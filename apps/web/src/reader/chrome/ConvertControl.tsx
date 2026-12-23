import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { convertTargetForFormat, type FileType, type LibraryBook } from "@ebook-reader/shared";

import { ConfirmDialog } from "../../components/ConfirmDialog";
import { PopoverClose } from "../../components/ui/Popover";
import { ApiError } from "../../lib/api-client";
import { useCancelConvert, useConvertingBook, useStartConvert } from "../../lib/use-library";
import { SettingsPopover } from "./SettingsPopover";
import { ToolbarButton } from "./ReaderToolbar";
import { useChromeHold } from "./use-auto-hide-chrome";

export function ConvertControl({ book }: { book: LibraryBook }) {
  if (book.convertedFrom !== null) {
    return <ConvertedBookSwitch book={book} sourceId={book.convertedFrom} />;
  }
  return <SourceBookControl book={book} />;
}

function ConvertedBookSwitch({ book, sourceId }: { book: LibraryBook; sourceId: string }) {
  const navigate = useNavigate();
  const sourceFormat: FileType = book.format === "epub" ? "pdf" : "epub";

  const openSource = () => {
    void navigate({ to: "/read", search: { book: sourceId, format: sourceFormat } });
  };

  // `title` matches the trigger's `label` exactly, matching every other
  // SettingsPopover consumer in this codebase (PdfReader/EpubReader keep the
  // two identical too) — Base UI's `Popover.Trigger` applies its own
  // `aria-label={title}` over the rendered trigger element, so a mismatch here
  // would silently override the more specific button label for screen readers.
  const label = `Show original ${labelFor(sourceFormat)}`;

  return (
    <SettingsPopover
      title={label}
      trigger={
        <ToolbarButton label={label}>
          <ConvertIcon />
        </ToolbarButton>
      }
    >
      <p className="text-sm text-reader-fg/80">
        You're reading the converted {labelFor(book.format)}. The original {labelFor(sourceFormat)} is one tap away.
      </p>
      <button
        type="button"
        onClick={openSource}
        className="rounded-card bg-ink-fill px-3 py-1.5 text-sm font-medium text-on-ink-fill transition hover:opacity-90"
      >
        Show original {labelFor(sourceFormat)}
      </button>
    </SettingsPopover>
  );
}

function labelFor(format: FileType): string {
  return format.toUpperCase();
}

const POOR_NOTE_STORAGE_KEY = "atrium:convert:poorNoteSeen";

function hasSeenPoorNote(sourceId: string): boolean {
  try {
    const raw = window.localStorage.getItem(POOR_NOTE_STORAGE_KEY);
    const seen: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(seen) && seen.includes(sourceId);
  } catch {
    return false;
  }
}

function markPoorNoteSeen(sourceId: string): void {
  try {
    const raw = window.localStorage.getItem(POOR_NOTE_STORAGE_KEY);
    const seen: string[] = raw ? JSON.parse(raw) : [];
    if (!seen.includes(sourceId)) {
      window.localStorage.setItem(POOR_NOTE_STORAGE_KEY, JSON.stringify([...seen, sourceId]));
    }
  } catch {
    // Best-effort — worst case the note reappears next time, which is safe.
  }
}

function messageFor(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.body && typeof err.body === "object" && "error" in err.body) {
    const message = (err.body as { error?: unknown }).error;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return fallback;
}

function triggerLabel(status: LibraryBook["convertStatus"], target: FileType): string {
  switch (status) {
    case "none":
      return `Convert to ${labelFor(target)}`;
    case "running":
      return `Converting to ${labelFor(target)}`;
    case "ready":
      return `Switch to ${labelFor(target)}`;
    case "poor":
      return `Switch to ${labelFor(target)} (looks scanned)`;
    case "failed":
      return "Conversion failed. Retry";
  }
}

function SourceBookControl({ book }: { book: LibraryBook }) {
  const navigate = useNavigate();
  const live = useConvertingBook(book);
  const start = useStartConvert();
  const cancel = useCancelConvert();
  const deletion = useCancelConvert();
  const [isAsking, setIsAsking] = useState(false);
  useChromeHold(isAsking);

  const current = live.data ?? book;
  const targetFormat = convertTargetForFormat(current.format);

  const [poorNoteFor, setPoorNoteFor] = useState<string | null>(null);
  if (current.convertStatus === "poor" && poorNoteFor !== current.id && !hasSeenPoorNote(current.id)) {
    setPoorNoteFor(current.id);
  }
  const poorNoteVisible = poorNoteFor === current.id;

  if (targetFormat === null) return null;

  const openConverted = () => {
    if (current.convertedTo) {
      void navigate({ to: "/read", search: { book: current.convertedTo, format: targetFormat } });
    }
  };

  const onTriggerClick = () => {
    if (current.convertStatus === "poor") markPoorNoteSeen(current.id);
  };

  const label = triggerLabel(current.convertStatus, targetFormat);

  return (
    <>
      <SettingsPopover
        title={label}
        trigger={
          <ToolbarButton label={label} onClick={onTriggerClick}>
            <span className="relative inline-flex">
              <ConvertIcon />
              {current.convertStatus === "running" && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-reader-accent motion-safe:animate-pulse"
                />
              )}
              {current.convertStatus === "failed" && (
                <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-danger" />
              )}
            </span>
          </ToolbarButton>
        }
      >
        {current.convertStatus === "none" && (
          <>
            <p className="text-sm text-reader-fg/80">
              {targetFormat === "epub"
                ? "A reflowable EPUB reads better on a phone. No pinch-zoom, no side-scroll. The PDF stays exactly as it is."
                : `Convert to a ${labelFor(targetFormat)} you can read here. The ${labelFor(current.format)} stays exactly as it is.`}
            </p>
            <button
              type="button"
              disabled={start.isPending}
              onClick={() => start.mutate(current.id)}
              className="rounded-card bg-ink-fill px-3 py-1.5 text-sm font-medium text-on-ink-fill transition hover:opacity-90 disabled:opacity-50"
            >
              {start.isPending ? "Starting…" : `Convert to ${labelFor(targetFormat)}`}
            </button>
            {start.isError && (
              <p role="alert" className="text-xs text-danger">
                {messageFor(start.error, "Couldn't start the conversion.")}
              </p>
            )}
          </>
        )}

        {current.convertStatus === "running" && (
          <>
            <p className="text-sm text-reader-fg/80 motion-safe:animate-pulse">
              Converting to {labelFor(targetFormat)}… this can take a while. Calibre works through it in the background.
              Come back anytime; the button keeps checking on its own.
            </p>
            <button
              type="button"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(current.id)}
              className="rounded-card border border-reader-border px-3 py-1.5 text-sm font-medium text-danger transition hover:bg-reader-surface disabled:opacity-50"
            >
              {cancel.isPending ? "Cancelling…" : "Cancel"}
            </button>
            {cancel.isError && (
              <p role="alert" className="text-xs text-danger">
                {messageFor(cancel.error, "Couldn't cancel. Try again.")}
              </p>
            )}
          </>
        )}

        {(current.convertStatus === "ready" || current.convertStatus === "poor") && (
          <>
            {current.convertStatus === "poor" && poorNoteVisible && (
              <p className="text-sm text-danger">
                This looks scanned. Expect little or no text in the {labelFor(targetFormat)}.
              </p>
            )}
            <p className="text-sm text-reader-fg/80">Ready to read as {labelFor(targetFormat)}.</p>
            <button
              type="button"
              onClick={openConverted}
              className="rounded-card bg-ink-fill px-3 py-1.5 text-sm font-medium text-on-ink-fill transition hover:opacity-90"
            >
              Switch to {labelFor(targetFormat)}
            </button>
            <PopoverClose
              onClick={() => {
                deletion.reset();
                setIsAsking(true);
              }}
              className="rounded-card border border-reader-border px-3 py-1.5 text-sm font-medium text-danger transition hover:bg-reader-surface"
            >
              Delete the {labelFor(targetFormat)}
            </PopoverClose>
          </>
        )}

        {current.convertStatus === "failed" && (
          <>
            <p className="text-sm text-danger">{current.convertError ?? "The conversion failed."}</p>
            <button
              type="button"
              disabled={start.isPending}
              onClick={() => start.mutate(current.id)}
              className="rounded-card bg-ink-fill px-3 py-1.5 text-sm font-medium text-on-ink-fill transition hover:opacity-90 disabled:opacity-50"
            >
              {start.isPending ? "Retrying…" : "Try again"}
            </button>
            {start.isError && (
              <p role="alert" className="text-xs text-danger">
                {messageFor(start.error, "Couldn't start the conversion.")}
              </p>
            )}
          </>
        )}
      </SettingsPopover>
      <ConfirmDialog
        open={isAsking}
        title={`Delete the converted ${labelFor(targetFormat)}?`}
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        danger
        pending={deletion.isPending}
        error={deletion.isError ? "Couldn't delete it. Try again." : null}
        onCancel={() => setIsAsking(false)}
        onConfirm={() => deletion.mutate(current.id, { onSuccess: () => setIsAsking(false) })}
      >
        The original {labelFor(current.format)} stays. Your place in the {labelFor(targetFormat)} is lost. You can
        convert it again later.
      </ConfirmDialog>
    </>
  );
}

function ConvertIcon() {
  const stroke = {
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 10V8a4 4 0 0 1 4-4h13" {...stroke} />
      <path d="M17 1l3 3-3 3" {...stroke} />
      <path d="M21 14v2a4 4 0 0 1-4 4H4" {...stroke} />
      <path d="M7 23l-3-3 3-3" {...stroke} />
    </svg>
  );
}
