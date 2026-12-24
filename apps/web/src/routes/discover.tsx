import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import type { CatalogBook } from "@ebook-reader/shared";

import { useApplyTheme } from "../reader/chrome/use-apply-theme";
import { useLibrary } from "../lib/use-library";
import { AppHeader } from "../components/AppHeader";
import { BUTTON } from "../components/button-styles";
import { PAGE_FRAME, PAGE_TITLE } from "../components/page-frame";
import { QuietSelect } from "../components/QuietSelect";
import { CatalogResultCard } from "../discover/CatalogResultCard";
import { useCatalogSearch } from "../discover/use-catalog";
import { CATALOG_LANGUAGES, CATALOG_TOPICS, DEFAULT_CATALOG_LANGUAGE } from "../discover/catalog-filters";

const routeApi = getRouteApi("/discover");

export function Discover() {
  useApplyTheme();

  const navigate = useNavigate();
  const search = routeApi.useSearch();

  const q = search.q ?? "";
  const topic = search.topic ?? "";
  const lang = search.lang ?? DEFAULT_CATALOG_LANGUAGE;

  const [searchInput, setSearchInput] = useState(q);
  const [shownQ, setShownQ] = useState(q);
  if (shownQ !== q) {
    setShownQ(q);
    setSearchInput(q);
  }

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === q) return;
    const id = setTimeout(() => {
      void navigate({
        to: "/discover",
        search: (prev) => ({ ...prev, q: trimmed || undefined }),
        replace: true,
      });
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  function setTopic(next: string) {
    void navigate({
      to: "/discover",
      search: (prev) => ({ ...prev, topic: next || undefined }),
    });
  }

  function setLang(next: string) {
    void navigate({
      to: "/discover",
      search: (prev) => ({
        ...prev,
        lang: next === DEFAULT_CATALOG_LANGUAGE ? undefined : next,
      }),
    });
  }

  const catalog = useCatalogSearch({
    q: q || undefined,
    topic: topic || undefined,
    languages: lang,
  });
  const books = useMemo(() => {
    const byId = new Map<number, CatalogBook>();
    for (const page of catalog.data?.pages ?? []) {
      for (const book of page.results) if (!byId.has(book.id)) byId.set(book.id, book);
    }
    return [...byId.values()];
  }, [catalog.data]);

  const library = useLibrary("recent");
  const inLibraryIds = useMemo(() => {
    const ids = new Set<string>();
    for (const book of library.data ?? []) {
      if (book.source === "gutenberg" && book.sourceId) ids.add(book.sourceId);
    }
    return ids;
  }, [library.data]);

  const isLanding = !q && !topic && lang === DEFAULT_CATALOG_LANGUAGE;
  const heading = isLanding ? "Popular on Project Gutenberg" : "Catalog results";

  return (
    <main className={`${PAGE_FRAME} gap-6 text-ink`}>
      <AppHeader
        actions={
          <Link to="/" className={BUTTON}>
            ‹ Back to library
          </Link>
        }
      />

      <header className="flex flex-col gap-1">
        <h1 className={PAGE_TITLE}>Discover</h1>
        <p className="text-sm text-ink-variant">Browse and import books from Project Gutenberg.</p>
      </header>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = searchInput.trim();
            void navigate({
              to: "/discover",
              search: (prev) => ({ ...prev, q: trimmed || undefined }),
            });
          }}
          className="flex flex-1 items-end gap-3 sm:max-w-md"
        >
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="font-ui text-xs font-semibold text-ink-variant ">Search</span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Title or author…"
              className="h-11 rounded-card border border-outline bg-paper-raised px-3 font-ui text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:text-input-phone"
            />
          </label>
          <button
            type="submit"
            className="rounded-sm border border-line-soft px-4 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-end gap-4">
          <QuietSelect
            stacked
            label="Topic"
            value={topic}
            onChange={setTopic}
            options={[{ value: "", label: "All topics" }, ...CATALOG_TOPICS.map((t) => ({ value: t, label: t }))]}
          />
          <QuietSelect
            stacked
            label="Language"
            value={lang}
            onChange={setLang}
            options={CATALOG_LANGUAGES.map((l) => ({ value: l.value, label: l.label }))}
          />
        </div>
      </div>

      <section aria-label="Catalog results" className="flex flex-col gap-5">
        <div className="flex items-baseline gap-3">
          <h2 className="font-display text-2xl font-semibold text-ink">{heading}</h2>
          {catalog.isPlaceholderData && catalog.isFetching && (
            <span role="status" className="font-ui text-sm text-ink-variant motion-safe:animate-pulse">
              Searching…
            </span>
          )}
        </div>

        {catalog.isLoading ? (
          <CatalogSkeleton />
        ) : catalog.isError && !catalog.data ? (
          <ErrorState
            title="Couldn't search the catalog"
            body="Atrium keeps its own copy of the Project Gutenberg catalog, and right after a restart it may still be importing it. Try again in a minute."
            onRetry={() => void catalog.refetch()}
          />
        ) : catalog.data ? (
          <CatalogResults
            books={books}
            inLibraryIds={inLibraryIds}
            searching={catalog.isPlaceholderData}
            hasMore={catalog.hasNextPage}
            loadingMore={catalog.isFetchingNextPage}
            moreFailed={catalog.isFetchNextPageError && !catalog.isFetchingNextPage}
            onMore={() => void catalog.fetchNextPage()}
          />
        ) : null}
      </section>
    </main>
  );
}

function CatalogResults({
  books,
  inLibraryIds,
  searching,
  hasMore,
  loadingMore,
  moreFailed,
  onMore,
}: {
  books: CatalogBook[];
  inLibraryIds: Set<string>;
  searching: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
  onMore: () => void;
}) {
  if (books.length === 0) {
    return <p className="text-ink-variant">No results. Try a different search or filter.</p>;
  }

  const busy = searching || loadingMore;

  return (
    <>
      <div
        className={`grid grid-cols-2 gap-x-6 gap-y-8 transition-opacity sm:grid-cols-3 lg:grid-cols-5 ${
          searching ? "opacity-50" : ""
        }`}
      >
        {books.map((book) => (
          <CatalogResultCard key={book.id} book={book} inLibrary={inLibraryIds.has(String(book.id))} />
        ))}
      </div>

      {hasMore && (
        <div className="flex flex-col items-center gap-3">
          {moreFailed && (
            <p role="alert" className="font-ui text-sm text-danger">
              The server didn&apos;t answer. Try again.
            </p>
          )}
          <button
            type="button"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) onMore();
            }}
            className="rounded-sm border border-line-soft px-5 py-2 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            {loadingMore ? "Loading…" : "More"}
          </button>
        </div>
      )}
    </>
  );
}

function ErrorState({ title, body, onRetry }: { title: string; body: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-line-soft/50 bg-paper-low/40 px-6 py-16 text-center">
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      <p className="max-w-md text-ink-variant">{body}</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-sm border border-line-soft px-4 py-1.5 text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        Try again
      </button>
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5" aria-hidden>
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="aspect-[2/3] w-full rounded-(--radius-cover) bg-paper-container" />
          <div className="h-4 w-3/4 rounded-sm bg-paper-container" />
          <div className="h-3 w-1/2 rounded-sm bg-paper-container" />
        </div>
      ))}
    </div>
  );
}
