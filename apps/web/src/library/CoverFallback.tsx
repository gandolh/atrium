import type { MediaKind } from "@ebook-reader/shared";

import { coverInitial, coverInitialVariant } from "../lib/cover-initial-variant";

export function CoverFallback({ title, kind = "book" }: { title: string; kind?: MediaKind }) {
  const Glyph = kind === "audio" ? NoteGlyph : kind === "video" ? PlayGlyph : BookGlyph;
  return (
    <span className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden px-3 pb-8 text-center">
      <span
        aria-hidden
        className={`pointer-events-none absolute font-display leading-none font-medium text-tile-initial select-none ${coverInitialVariant(title)}`}
      >
        {coverInitial(title)}
      </span>
      <Glyph className="relative h-8 w-8 text-ink-variant" />
      <span className="relative font-display text-title font-medium wrap-anywhere text-ink">{title}</span>
    </span>
  );
}

function BookGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H12v16H5.5A1.5 1.5 0 0 0 4 20.5z" strokeLinejoin="round" />
      <path d="M20 4.5A1.5 1.5 0 0 0 18.5 3H12v16h6.5a1.5 1.5 0 0 1 1.5 1.5z" strokeLinejoin="round" />
    </svg>
  );
}

function NoteGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 18V6l11-2v12" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </svg>
  );
}

function PlayGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path strokeLinejoin="round" d="M11 9.5v5l4-2.5z" fill="currentColor" />
    </svg>
  );
}
