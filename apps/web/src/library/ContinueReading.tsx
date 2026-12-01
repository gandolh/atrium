import { useState } from "react";
import type { LibraryBook } from "@ebook-reader/shared";

import { CoverArt } from "./CoverCard";

const RESUME_LIMIT = 3;

const ASSUMED_BYTES_PER_PAGE = 2000;
const ASSUMED_MINUTES_PER_PAGE = 1.2;
const MAX_ESTIMATED_MINUTES = 20 * 60;

export function ContinueReading({ books, onOpen }: { books: LibraryBook[]; onOpen: (book: LibraryBook) => void }) {
  if (books.length === 0) return null;

  return (
    <section aria-label="Continue" className="flex flex-col gap-3">
      <h2 className="font-ui text-ui font-semibold text-ink-variant">Continue</h2>
      <div className="grid grid-cols-1 gap-gutter sm:grid-cols-3">
        {books.map((book) => (
          <ResumeCard key={book.id} book={book} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

function ResumeCard({ book, onOpen }: { book: LibraryBook; onOpen: (book: LibraryBook) => void }) {
  const [imgFailed, setImgFailed] = useState(false);
  const kind = book.kind ?? "book";
  const pct = Math.round(book.progress * 100);
  const remaining = formatTimeRemaining(book);
  const thumbAspect = kind === "audio" ? "aspect-square" : kind === "video" ? "aspect-video" : "aspect-[2/3]";

  return (
    <button
      type="button"
      onClick={() => onOpen(book)}
      aria-label={`Resume ${book.title}${remaining ? `, ${remaining}` : ""}`}
      className="group flex w-full items-center gap-4 rounded-tile border border-line bg-paper-raised p-3 text-left shadow-l1 transition-[transform,box-shadow] duration-300 ease-paper focus-visible:outline-2 focus-visible:outline-accent motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-lift"
    >
      <span
        className={`relative block ${thumbAspect} w-16 shrink-0 overflow-hidden rounded-cover bg-paper-container shadow-l1 ring-1 ring-line`}
      >
        <CoverArt book={book} imgFailed={imgFailed} onImgError={() => setImgFailed(true)} />
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-ui text-body font-semibold wrap-anywhere text-ink">{book.title}</span>
        {book.author && <span className="text-ui font-normal wrap-anywhere text-ink-variant">{book.author}</span>}

        <span className="mt-1 flex items-center gap-2.5">
          <span className="h-[3px] max-w-40 flex-1 overflow-hidden rounded-full bg-line">
            <span className="block h-full bg-progress" style={{ width: `${pct}%` }} />
          </span>
          <span className="shrink-0 font-ui text-micro text-ink-variant">{remaining}</span>
        </span>
      </span>
    </button>
  );
}

export function pickResumeBooks(books: LibraryBook[], limit: number = RESUME_LIMIT): LibraryBook[] {
  return books
    .filter((b) => b.lastOpenedAt && b.progress > 0 && b.progress < 1)
    .sort((a, b) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? ""))
    .slice(0, limit);
}

export function formatTimeRemaining(book: LibraryBook): string {
  if (book.progress <= 0) return "Not started";

  const totalMinutes =
    book.kind === "audio" || book.kind === "video"
      ? book.durationSeconds != null
        ? book.durationSeconds / 60
        : null
      : Math.min(MAX_ESTIMATED_MINUTES, (book.sizeBytes / ASSUMED_BYTES_PER_PAGE) * ASSUMED_MINUTES_PER_PAGE);

  if (totalMinutes == null) return "In progress";

  const remainingMinutes = Math.max(1, Math.round(totalMinutes * (1 - book.progress)));
  return `${formatMinutes(remainingMinutes)} left`;
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 1) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}
