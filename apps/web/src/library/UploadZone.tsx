import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent, type RefObject } from "react";
import {
  detectFileType,
  EPUB_EXTENSIONS,
  EPUB_MIME_TYPES,
  MP3_EXTENSIONS,
  MP3_MIME_TYPES,
  MP4_EXTENSIONS,
  MP4_MIME_TYPES,
  PDF_EXTENSIONS,
  PDF_MIME_TYPES,
  WEBM_EXTENSIONS,
  WEBM_MIME_TYPES,
} from "@ebook-reader/shared";

const ACCEPT = [
  ...PDF_EXTENSIONS,
  ...EPUB_EXTENSIONS,
  ...MP3_EXTENSIONS,
  ...MP4_EXTENSIONS,
  ...WEBM_EXTENSIONS,
  ...PDF_MIME_TYPES,
  ...EPUB_MIME_TYPES,
  ...MP3_MIME_TYPES,
  ...MP4_MIME_TYPES,
  ...WEBM_MIME_TYPES,
].join(",");

const ACCEPT_AUDIO = [...MP3_EXTENSIONS, ...MP3_MIME_TYPES].join(",");

const INVALID_TYPE_MESSAGE =
  "Unsupported file type. Please upload a book (PDF/EPUB), music (MP3), or video (MP4/WebM) file.";
const INVALID_AUDIO_MESSAGE = "Unsupported file type. Only MP3 songs can be added here.";

function rejectionMessage(rejected: File[], total: number, audioOnly: boolean): string {
  if (total === 1) return audioOnly ? INVALID_AUDIO_MESSAGE : INVALID_TYPE_MESSAGE;
  const names = rejected.map((f) => f.name).join(", ");
  const count = rejected.length === 1 ? "1 file wasn't added" : `${rejected.length} files weren't added`;
  return audioOnly
    ? `${count}: ${names} (not MP3). Songs (MP3) only.`
    : `${count}: ${names} (unsupported type). Books (PDF/EPUB), music (MP3) and video (MP4/WebM) only.`;
}

export interface UploadZoneHandle {
  browse: () => void;
}

export function UploadZone({
  onFiles,
  busy,
  busyLabel = "Uploading…",
  disabled = false,
  variant = "hero",
  browseRef,
  audioOnly = false,
}: {
  onFiles: (files: File[]) => void;
  busy: boolean;
  busyLabel?: string;
  disabled?: boolean;
  variant?: "hero" | "ambient";
  browseRef?: RefObject<UploadZoneHandle | null>;
  audioOnly?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [windowDrag, setWindowDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = useCallback(
    (list: ArrayLike<File> | null | undefined) => {
      const files = Array.from(list ?? []);
      if (files.length === 0) return;
      setError(null);
      const valid = files.filter((file) => {
        const type = detectFileType(file.name, file.type);
        return audioOnly ? type === "mp3" : type !== null;
      });
      const rejected = files.filter((file) => !valid.includes(file));
      if (rejected.length > 0) setError(rejectionMessage(rejected, files.length, audioOnly));
      if (valid.length > 0) onFiles(valid);
    },
    [onFiles, audioOnly],
  );

  useEffect(() => {
    if (browseRef) browseRef.current = { browse: () => inputRef.current?.click() };
  }, [browseRef]);

  useEffect(() => {
    if (disabled) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setWindowDrag(true);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setWindowDrag(false);
    };
    const onDrop = (e: DragEvent) => {
      depth = 0;
      setWindowDrag(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      accept(e.dataTransfer?.files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [disabled, accept]);

  function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (disabled) return;
    accept(event.dataTransfer.files);
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      multiple
      accept={audioOnly ? ACCEPT_AUDIO : ACCEPT}
      disabled={disabled}
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        accept(files);
      }}
      className="hidden"
    />
  );

  const overlay = windowDrag && !disabled && (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-popup bg-paper/90 p-6 backdrop-blur-sm">
      <div className="grid h-full w-full place-items-center rounded-card border-2 border-dashed border-accent">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-card bg-paper-container">
            <UploadGlyph className="h-6 w-6 text-accent" />
          </span>
          <p className="font-display text-2xl font-semibold text-ink">
            {audioOnly ? "Drop to add songs" : "Drop to add to your library"}
          </p>
        </div>
      </div>
    </div>
  );

  const errorAlert = error && (
    <p
      role="alert"
      className="mt-3 rounded-card border border-danger/40 bg-danger-soft/50 px-4 py-2.5 text-sm text-danger"
    >
      {error}
    </p>
  );

  if (variant === "ambient") {
    return (
      <>
        {input}
        {overlay}
        {errorAlert}
      </>
    );
  }

  return (
    <section aria-label="Add to library">
      <div
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragActive(false);
        }}
        aria-disabled={disabled}
        className={`flex flex-col items-center justify-center gap-4 rounded-card border-2 border-dashed px-6 py-14 text-center transition-colors ${
          disabled
            ? "border-line-soft/50 bg-paper-low/20 opacity-60"
            : dragActive
              ? "border-accent bg-accent/5"
              : "border-line-soft bg-paper-low/40"
        }`}
      >
        <span className="grid h-14 w-14 place-items-center rounded-card bg-paper-container">
          <UploadGlyph className="h-6 w-6 text-accent" />
        </span>

        <div className="flex flex-col gap-1">
          <h2 className="font-display text-3xl font-medium text-ink">{audioOnly ? "Add songs" : "Add to Library"}</h2>
          <p className="text-ink-variant">
            {disabled
              ? "Uploading requires a connection."
              : audioOnly
                ? "Drag & drop MP3 files, or click to browse"
                : "Drag & drop a book, MP3, or video (MP4/WebM), or click to browse"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy || disabled}
          title={disabled ? "Requires connection" : undefined}
          className="rounded-card bg-ink-fill px-6 py-2.5 text-sm font-semibold text-on-ink-fill tabular-nums transition hover:opacity-90 disabled:opacity-50"
        >
          {disabled ? "Requires connection" : busy ? busyLabel : "Upload files"}
        </button>

        {input}
      </div>

      {overlay}
      {errorAlert}
    </section>
  );
}

function UploadGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
    </svg>
  );
}
