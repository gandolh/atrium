import { AnimatePresence, motion } from "motion/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LIBRARY_SORTS, MEDIA_KINDS, type LibraryBook, type LibrarySort, type MediaKind } from "@ebook-reader/shared";

import { ConfirmDialog } from "../components/ConfirmDialog";
import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { elementsMarked, neighbourAfterRemoval } from "../lib/neighbour-after-removal";
import { useDeleteBook, useLibraryList, useOfflineDownload, useUploadQueue } from "../lib/use-library";
import { useReconnectProgressSync } from "../lib/use-progress-sync";
import { STAGGER_MS, motionTransition, usePrefersReducedMotion } from "../lib/motion";
import { AppHeader } from "../components/AppHeader";
import { BUTTON, BUTTON_SOLID } from "../components/button-styles";
import { PAGE_FRAME, PAGE_TITLE } from "../components/page-frame";
import { PlusIcon } from "../components/places";
import { QuietSelect } from "../components/QuietSelect";
import { KindChips, type KindChoice } from "./LibraryHeader";
import { LibrarySearchField } from "./LibrarySearchField";
import { matchesQuery } from "./search";
import { FailedUploads } from "./FailedUploads";
import { UploadZone, type UploadZoneHandle } from "./UploadZone";
import { ContinueReading, pickResumeBooks } from "./ContinueReading";
import { CoverCard, type CoverDiscordProps } from "./CoverCard";
import { useAddToQueue, useJukeboxPlayers } from "../jukebox/use-jukebox";
import { OfflineBanner } from "./OfflineBanner";

const SORT_LABELS: Record<LibrarySort, string> = {
  recent: "Recent",
  title: "Title",
  author: "Author",
};

const KIND_LABELS: Record<MediaKind, string> = {
  book: "Books",
  audio: "Music",
  video: "Video",
};

const GRID =
  "grid grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(150px,1fr))] items-stretch gap-x-3 gap-y-3 min-[821px]:grid-cols-[repeat(auto-fill,minmax(152px,1fr))] min-[821px]:gap-y-4";

function cellSpan(book: LibraryBook): string | undefined {
  return (book.kind ?? "book") === "video" ? "col-span-2" : undefined;
}

const SEARCH_DEBOUNCE_MS = 120;

export function LibraryHome() {
  useApplyTheme();

  const navigate = useNavigate();
  const { kind, q } = useSearch({ from: "/" });
  const query = q ?? "";

  const [searchInput, setSearchInput] = useState(query);

  const lastWrittenQuery = useRef(query);

  useEffect(() => {
    if (query === lastWrittenQuery.current) return;
    lastWrittenQuery.current = query;
    setSearchInput(query);
  }, [query]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === query) return;
    const id = window.setTimeout(() => {
      lastWrittenQuery.current = trimmed;
      void navigate({
        to: "/",
        search: (prev) => ({ ...prev, q: trimmed || undefined }),
        replace: true,
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const [sort, setSort] = useState<LibrarySort>("recent");

  const { books, isOffline, isLoading, isError, refetch } = useLibraryList(sort);
  const offlineDownload = useOfflineDownload();
  useReconnectProgressSync(books, isOffline);

  const uploads = useUploadQueue();
  const uploading = uploads.progress !== null;
  const uploadLabel =
    uploads.progress && uploads.progress.total > 1
      ? `Adding ${uploads.progress.current} of ${uploads.progress.total}…`
      : "Uploading…";
  const remove = useDeleteBook();
  const [asked, setAsked] = useState<LibraryBook | null>(null);
  const [asking, setAsking] = useState(false);
  const focusAfterAsking = useRef<HTMLElement | null>(null);
  const askToRemove = useCallback((book: LibraryBook) => {
    focusAfterAsking.current = elementsMarked("data-cover-open").find((el) => el.dataset.coverOpen === book.id) ?? null;
    setAsked(book);
    setAsking(true);
  }, []);

  function confirmRemove() {
    if (!asked) return;
    const cover = focusAfterAsking.current;
    if (cover) focusAfterAsking.current = neighbourAfterRemoval(elementsMarked("data-cover-open"), cover);
    setAsking(false);
    remove.mutate(asked);
  }
  const jukeboxPlayers = useJukeboxPlayers({ poll: false });
  const queueOnDiscord = useAddToQueue();
  const discord = useMemo<CoverDiscordProps | undefined>(() => {
    const players = jukeboxPlayers.data ?? [];
    if (players.length === 0) return undefined;
    return {
      players,
      onAdd: async (book, guildId) => {
        await queueOnDiscord.mutateAsync({ guildId, args: { bookId: book.id, at: "end" } });
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jukeboxPlayers.data]);
  const uploadHandle = useRef<UploadZoneHandle | null>(null);
  const reduced = usePrefersReducedMotion();

  const trimmedQuery = query.trim();

  const chips = useMemo<KindChoice[]>(() => {
    const scoped = trimmedQuery ? books.filter((b) => matchesQuery(b, trimmedQuery)) : books;
    const byKind = new Map<MediaKind, number>(MEDIA_KINDS.map((k) => [k, 0]));
    for (const book of scoped) {
      const bookKind = book.kind ?? "book";
      byKind.set(bookKind, (byKind.get(bookKind) ?? 0) + 1);
    }
    return [
      { kind: undefined, label: "All", count: scoped.length },
      ...MEDIA_KINDS.map((k) => ({ kind: k, label: KIND_LABELS[k], count: byKind.get(k) ?? 0 })),
    ];
  }, [books, trimmedQuery]);

  const visible = useMemo(() => {
    const byKind = kind ? books.filter((b) => (b.kind ?? "book") === kind) : books;
    return trimmedQuery ? byKind.filter((b) => matchesQuery(b, trimmedQuery)) : byKind;
  }, [books, kind, trimmedQuery]);

  const libraryEmpty = books.length === 0;
  const hasItems = visible.length > 0;

  const resumeBooks = useMemo(() => pickResumeBooks(visible), [visible]);

  const openBook = useCallback(
    (book: LibraryBook) => {
      void navigate({ to: "/read", search: { format: book.format, book: book.id } });
    },
    [navigate],
  );

  const renderCover = useCallback(
    (book: LibraryBook): ReactNode => (
      <CoverCard
        book={book}
        onOpen={openBook}
        onDelete={askToRemove}
        deleteDisabled={isOffline}
        lookupDisabled={isOffline}
        discord={discord}
        offline={
          offlineDownload.isSupported
            ? {
                state: offlineDownload.stateOf(book.id),
                progress: offlineDownload.progressOf(book.id),
                canDownload: !isOffline,
                onDownload: () => offlineDownload.download(book),
                onRemove: () => offlineDownload.remove(book.id),
              }
            : undefined
        }
      />
    ),
    [isOffline, offlineDownload, askToRemove, openBook, discord],
  );

  const browse = () => uploadHandle.current?.browse();
  const addButton = (
    <button
      type="button"
      onClick={browse}
      disabled={uploading || isOffline}
      title={isOffline ? "Requires connection" : undefined}
      className={`${BUTTON_SOLID} max-[820px]:h-12 max-[820px]:w-full`}
    >
      <PlusIcon />
      {uploading ? uploadLabel : "Add"}
    </button>
  );
  const sortSelect = !libraryEmpty && (
    <QuietSelect
      label="Sort by"
      value={sort}
      onChange={setSort}
      options={LIBRARY_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
    />
  );

  return (
    <main className={`${PAGE_FRAME} gap-5 text-ink`}>
      <AppHeader
        search={
          !libraryEmpty && (
            <LibrarySearchField
              value={searchInput}
              onChange={setSearchInput}
              resultsSummary={
                trimmedQuery
                  ? `${visible.length} ${visible.length === 1 ? "result" : "results"} for ${trimmedQuery}`
                  : undefined
              }
            />
          )
        }
        actions={!libraryEmpty && addButton}
      />

      {isOffline && <OfflineBanner />}

      {!libraryEmpty && (
        <UploadZone
          onFiles={uploads.add}
          busy={uploading}
          busyLabel={uploadLabel}
          disabled={isOffline}
          variant="ambient"
          browseRef={uploadHandle}
        />
      )}

      {uploads.failed.length > 0 && (
        <FailedUploads
          failed={uploads.failed}
          className="rounded-card border border-danger bg-danger-soft px-4 py-2.5 text-ui font-normal text-danger"
        />
      )}

      <ContinueReading books={resumeBooks} onOpen={openBook} />

      <section aria-label="Library" className="flex flex-col gap-5 max-[820px]:gap-4">
        <div className="flex items-center justify-between gap-4">
          <h1 className={PAGE_TITLE}>Your library</h1>
          <div className="min-[821px]:hidden">{sortSelect}</div>
        </div>

        {!libraryEmpty && (
          <div className="grid grid-cols-2 gap-3 min-[821px]:hidden">
            <Link to="/discover" className={`${BUTTON} h-12 w-full`}>
              Browse catalogs
            </Link>
            {addButton}
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <KindChips active={kind} choices={chips} />
          <div className="max-[820px]:hidden">{sortSelect}</div>
        </div>

        {trimmedQuery && !isLoading && !isError && (
          <div className="-mt-2 flex items-center justify-between gap-3">
            <p className="font-ui text-ui font-normal text-ink-variant">
              {visible.length} {visible.length === 1 ? "result" : "results"} for “{trimmedQuery}”
            </p>
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="rounded-sm font-ui text-ui font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              Clear search
            </button>
          </div>
        )}

        {isLoading ? (
          <GallerySkeleton />
        ) : isError ? (
          <EmptyState
            title="Couldn't load your library"
            body="The server didn't answer. Try again in a moment."
            action={
              <button type="button" onClick={refetch} className={BUTTON}>
                Try again
              </button>
            }
          />
        ) : libraryEmpty ? (
          <div className="flex flex-col items-center gap-5 py-4 text-center">
            <div className="flex flex-col gap-1.5">
              <p className="font-display text-display-phone font-medium text-ink">Nothing here yet</p>
              <p className="max-w-md text-ink-variant">
                Add a book, a track or a video and it shows up here as a cover, or import a free classic from Project
                Gutenberg.
              </p>
            </div>
            <div className="w-full max-w-xl">
              <UploadZone
                onFiles={uploads.add}
                busy={uploading}
                busyLabel={uploadLabel}
                disabled={isOffline}
                variant="hero"
                browseRef={uploadHandle}
              />
            </div>
            <Link to="/discover" className={BUTTON}>
              Browse catalogs
            </Link>
          </div>
        ) : !hasItems ? (
          <EmptyState
            title={
              trimmedQuery ? "No matches" : kind ? `No ${KIND_LABELS[kind].toLowerCase()} yet` : "Nothing here yet"
            }
            body={
              trimmedQuery
                ? `Nothing in your library matches “${trimmedQuery}”${kind ? ` in ${KIND_LABELS[kind].toLowerCase()}` : ""}.`
                : "Nothing in your library matches this filter."
            }
            action={
              <Link to="/" search={{ kind: undefined, q: undefined }} className={BUTTON}>
                Show everything
              </Link>
            }
          />
        ) : (
          <div className={GRID}>
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((book, i) => (
                <motion.div
                  key={book.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={motionTransition("refilter", reduced, {
                    delay: (Math.min(i, 11) * STAGGER_MS) / 1000,
                  })}
                  className={`h-full ${cellSpan(book) ?? ""}`}
                >
                  {renderCover(book)}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={asking}
        title={`Remove \u201c${asked?.title ?? ""}\u201d from the library?`}
        confirmLabel="Remove"
        danger
        finalFocus={focusAfterAsking}
        onCancel={() => setAsking(false)}
        onConfirm={confirmRemove}
      >
        Its file is deleted for everyone.
      </ConfirmDialog>
    </main>
  );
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

function GallerySkeleton() {
  return (
    <div className={GRID} aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="aspect-[2/3] w-full rounded-cover bg-paper-container" />
          <div className="h-4 w-3/4 rounded-sm bg-paper-container" />
          <div className="h-3 w-1/2 rounded-sm bg-paper-container" />
        </div>
      ))}
    </div>
  );
}
