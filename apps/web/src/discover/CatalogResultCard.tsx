import { useState } from "react";
import type { CatalogBook } from "@ebook-reader/shared";

import { ApiError } from "../lib/api-client";
import { CoverFallback } from "../library/CoverFallback";
import { useImportBook } from "./use-catalog";

/**
 * A single catalog search result. Mirrors `CoverCard`'s 2:3
 * portrait / 2px radius / typographic-fallback treatment so the catalog reads
 * as the same visual family as the library grid, plus the "In library" badge
 * and the import action this surface adds.
 *
 * The typographic fallback tile renders UNDER the cover image, which fades in
 * over it on load — so lazy-loading below the fold shows the title on the
 * spec's tinted tile instead of a dead gray slab, and a failed cover URL
 * simply stays on the fallback.
 *
 * Each card owns its own `useImportBook` mutation so in-flight/success/error
 * state never leaks between cards — importing one book doesn't disturb the
 * "Add to library" affordance on any other.
 */
export function CatalogResultCard({ book, inLibrary }: { book: CatalogBook; inLibrary: boolean }) {
  const importMutation = useImportBook();
  const author = book.authors[0] ?? "Unknown author";
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-(--radius-cover) bg-paper-container shadow-[0_8px_16px_-6px_rgba(28,27,27,0.18)] ring-1 ring-line-soft/40">
        <CoverFallback title={book.title} />
        {book.coverUrl && !coverFailed && (
          <img
            src={book.coverUrl}
            alt=""
            loading="lazy"
            onLoad={() => setCoverLoaded(true)}
            onError={() => setCoverFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${
              coverLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {inLibrary && (
          <span className="absolute top-2.5 left-2.5 rounded-(--radius-cover) bg-ink/70 px-2 py-1 text-micro leading-none font-semibold text-white  backdrop-blur-sm">
            In library
          </span>
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        <p title={book.title} className="font-display text-base leading-snug font-semibold wrap-anywhere text-ink">
          {book.title}
        </p>
        <p title={author} className="text-sm wrap-anywhere text-ink-variant">
          {author}
        </p>
        <p className="text-xs font-semibold text-ink-variant ">{book.downloadCount.toLocaleString()} downloads</p>
      </div>

      <ImportAction book={book} inLibrary={inLibrary} mutation={importMutation} />
    </div>
  );
}

function ImportAction({
  book,
  inLibrary,
  mutation,
}: {
  book: CatalogBook;
  inLibrary: boolean;
  mutation: ReturnType<typeof useImportBook>;
}) {
  if (!book.epubAvailable) {
    return <p className="text-xs text-ink-variant">No EPUB available</p>;
  }

  if (mutation.isError) {
    // Adding a book is the one step that still reaches Project Gutenberg (search runs on Atrium's own copy),
    // so a 502 says so; any other refusal stays generic.
    const unreachable = mutation.error instanceof ApiError && mutation.error.status === 502;
    return (
      <div className="flex items-center gap-2">
        <p className="text-xs text-danger">{unreachable ? "Couldn't reach Project Gutenberg." : "Import failed."}</p>
        <button
          type="button"
          onClick={() => mutation.mutate(book.id)}
          className="rounded-sm border border-line-soft px-2 py-1 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          Retry
        </button>
      </div>
    );
  }

  if (mutation.isSuccess) {
    return <p className="text-xs text-ink-variant">Added to library.</p>;
  }

  // Reimport stays allowed even when the badge already shows (brief: creates a
  // second card) — the action only ever reflects THIS mutation's own state.
  return (
    <button
      type="button"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate(book.id)}
      className="w-fit rounded-sm border border-line-soft px-3 py-1.5 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
    >
      {mutation.isPending ? "Adding…" : inLibrary ? "Add again" : "Add to library"}
    </button>
  );
}
