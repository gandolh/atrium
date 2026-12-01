import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { kindForFormat, type FileType, type LibraryBook, type MediaKind } from "@ebook-reader/shared";

import { useReaderStore } from "../store/reader-store";
import { coverUrl, fetchBookById, fetchLibrary, updateProgress } from "../lib/library-api";
import { useActiveProfileId } from "../lib/auth";
import { libraryKey } from "../lib/use-library";
import { useProgressSync } from "../lib/use-progress-sync";
import { useHydrateBook } from "../lib/use-hydrate-book";
import { useDevSampleFile } from "../reader/pdf/dev/use-dev-sample-file";
import { useDevSampleEpub } from "../reader/epub/dev/use-dev-sample-epub";
import { ReaderChunkErrorBoundary } from "../reader/ReaderChunkErrorBoundary";
import { VersionPicker } from "../reader/chrome";
import { useMotionTransition } from "../lib/motion";
import { coverLayoutId } from "../lib/cover-layout-id";

const routeApi = getRouteApi("/read");

const PdfReader = lazy(() => import("../reader/pdf").then((m) => ({ default: m.PdfReader })));
const EpubReader = lazy(() => import("../reader/epub").then((m) => ({ default: m.EpubReader })));

const AudioPlayer = lazy(() => import("../player/AudioPlayer").then((m) => ({ default: m.AudioPlayer })));
const VideoPlayer = lazy(() => import("../player/VideoPlayer").then((m) => ({ default: m.VideoPlayer })));

export function Read() {
  const search = routeApi.useSearch();
  const loadedFormat = useReaderStore((s) => s.loadedFormat);
  const effectiveFormat = (search.format ?? loadedFormat ?? null) as FileType | null;
  const kind: MediaKind = effectiveFormat ? kindForFormat(effectiveFormat) : "book";

  if (kind === "audio" || kind === "video") {
    return <MediaRoute key={search.book ?? ""} bookId={search.book} kind={kind} />;
  }

  return <BookReader />;
}

function isNewer(a: string | null, b: string | null): boolean {
  if (!a) return false;
  if (!b) return true;
  return a > b;
}

function BookReader() {
  const { format, book, dev } = routeApi.useSearch();
  const loadedFile = useReaderStore((s) => s.loadedFile);
  const loadedFormat = useReaderStore((s) => s.loadedFormat);
  const loadedBookId = useReaderStore((s) => s.loadedBookId);

  const profileId = useActiveProfileId();
  const libraryQuery = useQuery({
    queryKey: libraryKey(profileId, "recent"),
    queryFn: () => fetchLibrary("recent"),
    enabled: Boolean(book),
  });
  const sourceRow = libraryQuery.data?.find((b) => b.id === book) ?? null;
  const partnerId = sourceRow?.convertedFrom ?? sourceRow?.convertedTo ?? null;

  const partnerRowQuery = useQuery({
    queryKey: ["library", "book", partnerId] as const,
    queryFn: () => fetchBookById(partnerId as string),
    enabled: Boolean(partnerId),
  });

  const resolvedIdRef = useRef<{ requested: string; resolved: string } | null>(null);
  const resolvedBookId = useMemo(() => {
    if (!book) return book;
    if (resolvedIdRef.current?.requested === book) return resolvedIdRef.current.resolved;

    if (!libraryQuery.data) {
      if (!libraryQuery.isError && !libraryQuery.isPaused) return undefined;
      resolvedIdRef.current = { requested: book, resolved: book };
      return book;
    }

    if (!partnerId) {
      resolvedIdRef.current = { requested: book, resolved: book };
      return book;
    }
    if (!partnerRowQuery.data || partnerRowQuery.data.id !== partnerId) return undefined;

    const isExplicitSwitch = loadedBookId === partnerId;

    let winner = book;
    if (!isExplicitSwitch && isNewer(partnerRowQuery.data.lastReadAt, sourceRow?.lastReadAt ?? null)) {
      winner = partnerId;
    }
    resolvedIdRef.current = { requested: book, resolved: winner };
    return winner;
  }, [
    book,
    libraryQuery.data,
    libraryQuery.isError,
    libraryQuery.isPaused,
    partnerId,
    partnerRowQuery.data,
    sourceRow,
    loadedBookId,
  ]);

  const hydrate = useHydrateBook(resolvedBookId);

  const touchedRowRef = useRef<string | null>(null);
  useEffect(() => {
    const row = hydrate.book;
    if (!row || (row.convertedFrom === null && row.convertedTo === null)) return;
    if (touchedRowRef.current === row.id) return;
    touchedRowRef.current = row.id;
    void fetchBookById(row.id)
      .then((own) => updateProgress(own.id, own.progress, own.locator))
      .catch(() => {
        // Offline or gone: nothing to keep sticky, and nothing worth retrying.
      });
  }, [hydrate.book]);

  useProgressSync();

  const devWantsEpub = (loadedFormat ?? format) === "epub";
  const devPdf = useDevSampleFile(Boolean(dev) && !devWantsEpub);
  const devEpub = useDevSampleEpub(Boolean(dev) && devWantsEpub);
  const devFile = devWantsEpub ? devEpub : devPdf;

  if (hydrate.book && hydrate.book.kind !== "book") {
    return <MediaRoute key={book ?? ""} bookId={book} kind={hydrate.book.kind} />;
  }

  const file = loadedFile ?? devFile;
  const effectiveFormat = loadedFormat ?? format ?? (devFile ? (devWantsEpub ? "epub" : "pdf") : null);

  if (!file) {
    if (hydrate.status === "loading" || (book && hydrate.status === "idle")) {
      return <OpeningState book={hydrate.book ?? sourceRow} bookId={book} progress={hydrate.progress} />;
    }
    if (hydrate.status === "error") {
      return <OpeningErrorState book={hydrate.book ?? sourceRow} bookId={book} onRetry={hydrate.retry} />;
    }
    return <NoFileState format={effectiveFormat} notFound={hydrate.status === "not-found"} />;
  }

  const chunkErrorFallback = (retry: () => void) => (
    <OpeningErrorState
      book={hydrate.book}
      bookId={book}
      onRetry={retry}
      detail="Couldn't load the reader — the app may have updated. Reload to try again."
    />
  );

  if (effectiveFormat === "pdf") {
    return (
      <ReaderChunkErrorBoundary fallback={chunkErrorFallback}>
        <Suspense fallback={<OpeningState book={hydrate.book} bookId={book} progress={null} />}>
          <PdfReader file={file} book={hydrate.book} />
          {hydrate.book && <VersionPicker book={hydrate.book} />}
        </Suspense>
      </ReaderChunkErrorBoundary>
    );
  }

  if (effectiveFormat === "epub") {
    return (
      <ReaderChunkErrorBoundary fallback={chunkErrorFallback}>
        <Suspense fallback={<OpeningState book={hydrate.book} bookId={book} progress={null} />}>
          <EpubReader file={file} book={hydrate.book} />
        </Suspense>
      </ReaderChunkErrorBoundary>
    );
  }

  return <NoFileState format={effectiveFormat} />;
}

function MediaRoute({ bookId, kind }: { bookId: string | undefined; kind: MediaKind }) {
  const hydrate = useHydrateBook(bookId, kind);

  if (!bookId) {
    return <NoFileState format={null} />;
  }

  if (!hydrate.book) {
    if (hydrate.status === "error") {
      return <OpeningErrorState book={hydrate.book} onRetry={hydrate.retry} />;
    }
    if (hydrate.status === "not-found") {
      return <NoFileState format={null} notFound />;
    }
    return <OpeningState book={hydrate.book} progress={null} />;
  }

  const chunkErrorFallback = (retry: () => void) => (
    <OpeningErrorState
      book={hydrate.book}
      onRetry={retry}
      detail="Couldn't load the player — the app may have updated. Reload to try again."
    />
  );

  const Player = kind === "audio" ? AudioPlayer : VideoPlayer;
  return (
    <ReaderChunkErrorBoundary fallback={chunkErrorFallback}>
      <Suspense fallback={<OpeningState book={hydrate.book} progress={null} />}>
        <Player book={hydrate.book} />
      </Suspense>
    </ReaderChunkErrorBoundary>
  );
}

function NoFileState({ format, notFound }: { format: string | null; notFound?: boolean }) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12">
      <h1 className="font-display text-2xl font-semibold">No book open</h1>
      <p className="text-reader-fg/80">
        {notFound
          ? "That book isn't in your library anymore — it may have been removed."
          : `Nothing to read yet. The open file lives only in memory, so a direct visit or refresh has nothing to show${format ? ` for “${format}”` : ""}. Your books are saved though — reopen one from your library.`}
      </p>
      <Link
        to="/"
        className="w-fit rounded-md border border-reader-border bg-reader-surface px-4 py-2 text-sm font-medium"
      >
        Go to your library
      </Link>
    </main>
  );
}

function OpeningState({
  book,
  bookId,
  progress,
}: {
  book: LibraryBook | null;
  bookId?: string;
  progress: number | null;
}) {
  const pct = progress !== null ? Math.round(progress * 100) : null;
  return (
    <main className="grid min-h-[calc(100vh-var(--dock-height,0px))] place-items-center bg-reader-bg px-4">
      <div className="flex w-full max-w-xs flex-col items-center gap-6 text-center">
        <BookCoverTile book={book} bookId={bookId} />
        <div className="flex w-full flex-col gap-3">
          <h1 className="font-display text-xl leading-snug font-semibold text-reader-fg">
            {book ? book.title : "Opening your book…"}
          </h1>
          <div
            role="progressbar"
            aria-label="Downloading book"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct ?? undefined}
            className="h-1 w-full overflow-hidden rounded-full bg-reader-border/60"
          >
            {pct !== null ? (
              <div
                className="h-full rounded-full bg-reader-accent transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            ) : (
              <div className="h-full w-1/3 rounded-full bg-reader-accent motion-safe:animate-pulse" />
            )}
          </div>
          <p className="text-sm text-reader-fg/80">
            {pct !== null ? `Downloading… ${pct}%` : "Fetching from your library…"}
          </p>
        </div>
      </div>
    </main>
  );
}

function OpeningErrorState({
  book,
  bookId,
  onRetry,
  detail = "The download didn't finish — the connection may have dropped.",
}: {
  book: LibraryBook | null;
  bookId?: string;
  onRetry: () => void;
  detail?: string;
}) {
  return (
    <main className="grid min-h-[calc(100vh-var(--dock-height,0px))] place-items-center bg-reader-bg px-4">
      <div className="flex w-full max-w-xs flex-col items-center gap-5 text-center">
        <BookCoverTile book={book} bookId={bookId} dimmed />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-xl leading-snug font-semibold text-reader-fg">
            Couldn't open {book ? `“${book.title}”` : "your book"}
          </h1>
          <p className="text-sm text-reader-fg/80">{detail}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-card bg-ink-fill px-4 py-2 text-sm font-medium text-on-ink-fill"
          >
            Try again
          </button>
          <Link
            to="/"
            className="rounded-md border border-reader-border bg-reader-surface px-4 py-2 text-sm font-medium text-reader-fg"
          >
            Back to library
          </Link>
        </div>
      </div>
    </main>
  );
}

function BookCoverTile({ book, bookId, dimmed }: { book: LibraryBook | null; bookId?: string; dimmed?: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  const transition = useMotionTransition("expand");
  const layoutId = bookId ?? book?.id;
  return (
    <motion.div
      layoutId={layoutId ? coverLayoutId(layoutId) : undefined}
      layout
      transition={transition}
      className={`aspect-[2/3] w-28 overflow-hidden rounded-sm bg-reader-surface shadow-[0_8px_16px_-6px_rgba(28,27,27,0.25)] ring-1 ring-reader-border/50 ${
        dimmed ? "opacity-60" : ""
      }`}
    >
      {book?.hasCover && !imgFailed ? (
        <img
          src={coverUrl(book.id, book.coverVersion)}
          alt=""
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center px-2 text-center font-display text-sm leading-tight font-semibold text-reader-fg/80">
          {book?.title ?? ""}
        </span>
      )}
    </motion.div>
  );
}
