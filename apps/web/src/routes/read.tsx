import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { kindForFormat, type FileType, type LibraryBook, type MediaKind } from "@ebook-reader/shared";

import { keepBookOnScreen, useReaderStore } from "../store/reader-store";
import { coverUrl, fetchBookById, fetchLibrary, updateProgress } from "../lib/library-api";
import { useActiveProfileId, useAuthStore } from "../lib/auth";
import { libraryKey, useCancelConvert } from "../lib/use-library";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useProgressSync } from "../lib/use-progress-sync";
import { useHydrateBook, useOpening } from "../lib/use-hydrate-book";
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
  const effectiveFormat = search.format ?? loadedFormat ?? null;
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

  // Which of the pair opens is settled once per requested id: a later refetch that moves lastReadAt must not swap
  // the open book out from under the reader.
  const [settled, setSettled] = useState<{ requested: string; resolved: string } | null>(null);
  // This open reader had the other one, so the address changed because the reader chose this one.
  const isSwitch = partnerId !== null && settled?.resolved === partnerId;

  // The list says only that there is a pair: its row has the later time of the two. So the server is asked for both,
  // each with its own place, and anew at every opening.
  const pairQuery = useQuery({
    queryKey: ["library", "pair", book, partnerId] as const,
    queryFn: () => Promise.all([fetchBookById(book as string), fetchBookById(partnerId as string)]),
    enabled: Boolean(book && partnerId) && settled?.requested !== book && !isSwitch,
    gcTime: 0,
    retry: false,
  });

  let candidate: string | undefined;
  if (book) {
    if (!libraryQuery.data) {
      candidate = libraryQuery.isError || libraryQuery.isPaused ? book : undefined;
    } else if (!partnerId) {
      candidate = book;
    } else if (isSwitch || pairQuery.isError || pairQuery.isPaused) {
      candidate = book;
    } else if (pairQuery.data) {
      const [asked, partner] = pairQuery.data;
      candidate = isNewer(partner.lastReadAt, asked.lastReadAt) ? partnerId : book;
    }
  }
  // The server says which one was read last. Without its word a downloaded book opens itself.
  const opening = useOpening(book);
  const isServerAway = [libraryQuery, pairQuery].some((query) => query.failureCount > 0 || query.isPaused);
  if (candidate === undefined && opening.isFileHere && (opening.isOver || isServerAway)) candidate = book;
  if (book && candidate !== undefined && settled?.requested !== book) {
    setSettled({ requested: book, resolved: candidate });
  }
  const resolvedBookId = !book ? book : settled?.requested === book ? settled.resolved : candidate;

  const hydrate = useHydrateBook(resolvedBookId, "book", opening.until);

  // Remembers which one of a pair was open. Once the book is open, for a place on its way to the server would lose to
  // this write. It has the time of the question where to open, so a page turned on another device since stays.
  const { askedAt } = hydrate;
  const touchedRowRef = useRef<string | null>(null);
  useEffect(() => {
    const row = hydrate.book;
    if (!row || askedAt === null || (row.convertedFrom === null && row.convertedTo === null)) return;
    if (touchedRowRef.current === row.id) return;
    touchedRowRef.current = row.id;
    const openedAs = useAuthStore.getState().activeProfileId;
    const readAt = new Date(askedAt).toISOString();
    void fetchBookById(row.id)
      .then((own) => {
        if (useAuthStore.getState().activeProfileId !== openedAs) return;
        return updateProgress(own.id, own.progress, own.locator, openedAs ?? undefined, undefined, { readAt });
      })
      .catch(() => {
        // Offline or gone: nothing to keep sticky, and nothing worth retrying.
      });
  }, [hydrate.book, askedAt]);

  useProgressSync(hydrate);
  useEffect(() => keepBookOnScreen(), []);

  // The other one of the pair opened. It gets its own address, or "Show original" would lead to where it is already.
  const navigate = useNavigate();
  const openedFormat = hydrate.isOpen && resolvedBookId !== book ? loadedFormat : null;
  useEffect(() => {
    if (openedFormat === null) return;
    void navigate({ to: "/read", search: { book: resolvedBookId, format: openedFormat }, replace: true });
  }, [openedFormat, resolvedBookId, navigate]);

  const deletion = useCancelConvert();
  const deleteCopyOf = (original: string, originalFormat: FileType) => {
    deletion.mutate(original, {
      onSuccess: () => {
        // The address may be the original's already, and then only this lets go of the copy.
        setSettled({ requested: original, resolved: original });
        void navigate({ to: "/read", search: { book: original, format: originalFormat }, replace: true });
      },
    });
  };

  const devWantsEpub = (loadedFormat ?? format) === "epub";
  const devPdf = useDevSampleFile(Boolean(dev) && !devWantsEpub);
  const devEpub = useDevSampleEpub(Boolean(dev) && devWantsEpub);
  const devFile = devWantsEpub ? devEpub : devPdf;

  if (hydrate.book && hydrate.book.kind !== "book") {
    return <MediaRoute key={book ?? ""} bookId={book} kind={hydrate.book.kind} />;
  }

  // Until the server has said which of the pair opens, either of them may be the one.
  const mayOpen = resolvedBookId === undefined ? [book, partnerId] : [resolvedBookId];
  const isFromBefore = !hydrate.isOpen && loadedBookId !== null && mayOpen.includes(loadedBookId);
  // The book that was open before stays on the screen until this one is there, and not when it can't be opened.
  const isOpenFailed = hydrate.status !== "idle" && hydrate.status !== "loading";
  const file = (isFromBefore || isOpenFailed ? null : loadedFile) ?? devFile;
  const effectiveFormat = loadedFormat ?? format ?? (devFile ? (devWantsEpub ? "epub" : "pdf") : null);

  if (!file) {
    if (hydrate.status === "loading" || (book && hydrate.status === "idle")) {
      return <OpeningState book={hydrate.book ?? sourceRow} bookId={book} progress={hydrate.progress} />;
    }
    if (hydrate.status === "error") {
      return <OpeningErrorState book={hydrate.book ?? sourceRow} bookId={book} onRetry={hydrate.retry} />;
    }
    if (hydrate.status === "file-missing") {
      const row = hydrate.book ?? sourceRow;
      const original = row?.convertedFrom ?? null;
      const originalFormat: FileType = row?.format === "epub" ? "pdf" : "epub";
      return (
        <OpeningErrorState
          book={row}
          bookId={book}
          onRetry={hydrate.retry}
          detail="Its file isn't on the server."
          copy={
            row && original !== null
              ? {
                  name: row.format.toUpperCase(),
                  originalName: originalFormat.toUpperCase(),
                  onAsk: () => deletion.reset(),
                  onDelete: () => deleteCopyOf(original, originalFormat),
                  isDeleting: deletion.isPending,
                  isDeleteFailed: deletion.isError,
                }
              : null
          }
        />
      );
    }
    return <NoFileState format={effectiveFormat} notFound={hydrate.status === "not-found"} />;
  }

  const chunkErrorFallback = (retry: () => void) => (
    <OpeningErrorState
      book={hydrate.book}
      bookId={book}
      onRetry={retry}
      detail="Couldn't load the reader. The app may have updated. Reload to try again."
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

  // The library is read again when another tab switches the profile. The player stays on the screen meanwhile.
  const [lastRow, setLastRow] = useState<LibraryBook | null>(null);
  if (hydrate.book && hydrate.book !== lastRow) setLastRow(hydrate.book);
  const row = hydrate.book ?? lastRow;

  if (!bookId) {
    return <NoFileState format={null} />;
  }

  if (hydrate.status === "not-found") {
    return <NoFileState format={null} notFound />;
  }
  if (!row) {
    if (hydrate.status === "error") {
      return <OpeningErrorState book={null} onRetry={hydrate.retry} />;
    }
    return <OpeningState book={null} progress={null} />;
  }

  const chunkErrorFallback = (retry: () => void) => (
    <OpeningErrorState
      book={row}
      onRetry={retry}
      detail="Couldn't load the player. The app may have updated. Reload to try again."
    />
  );

  const Player = kind === "audio" ? AudioPlayer : VideoPlayer;
  return (
    <ReaderChunkErrorBoundary fallback={chunkErrorFallback}>
      <Suspense fallback={<OpeningState book={row} progress={null} />}>
        <Player book={row} />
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
          ? "That book isn't in your library anymore. It may have been removed."
          : `Nothing to read yet. The open file lives only in memory, so a direct visit or refresh has nothing to show${format ? ` for “${format}”` : ""}. Your books are saved though. Reopen one from your library.`}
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

interface ConvertedCopy {
  name: string;
  originalName: string;
  onAsk: () => void;
  onDelete: () => void;
  isDeleting: boolean;
  isDeleteFailed: boolean;
}

function OpeningErrorState({
  book,
  bookId,
  onRetry,
  detail = "The download didn't finish. The connection may have dropped.",
  copy = null,
}: {
  book: LibraryBook | null;
  bookId?: string;
  onRetry: () => void;
  detail?: string;
  /** A converted copy that can only be deleted. */
  copy?: ConvertedCopy | null;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <main className="grid min-h-[calc(100vh-var(--dock-height,0px))] place-items-center bg-reader-bg px-4">
      <div className="flex w-full max-w-xs flex-col items-center gap-5 text-center">
        <BookCoverTile book={book} bookId={bookId} dimmed />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-xl leading-snug font-semibold text-reader-fg">
            Couldn't open {book ? `“${book.title}”` : "your book"}
          </h1>
          <p className="text-sm text-reader-fg/80">{detail}</p>
          {copy && (
            <p className="text-sm text-reader-fg/80">
              This is a converted copy. Delete it to go back to the original {copy.originalName}.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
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
          {copy && (
            <button
              type="button"
              onClick={() => {
                copy.onAsk();
                setAsking(true);
              }}
              className="rounded-card border border-reader-border px-4 py-2 text-sm font-medium text-danger transition hover:bg-reader-surface disabled:opacity-50"
            >
              Delete the {copy.name}
            </button>
          )}
        </div>
        {copy && (
          <ConfirmDialog
            open={asking}
            title={`Delete the converted ${copy.name}?`}
            confirmLabel="Delete"
            pendingLabel="Deleting…"
            danger
            pending={copy.isDeleting}
            error={copy.isDeleteFailed ? "Couldn't delete it. Try again." : null}
            onCancel={() => setAsking(false)}
            onConfirm={copy.onDelete}
          >
            The original {copy.originalName} stays. Your place in the {copy.name} is lost. You can convert it again
            later.
          </ConfirmDialog>
        )}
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
