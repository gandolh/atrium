import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

export function MediaFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[calc(100vh-var(--dock-height,0px))] flex-col bg-reader-bg text-reader-fg">
      <header className="flex items-center gap-4 border-b border-reader-border/60 px-5 py-3">
        <Link
          to="/"
          aria-label="Back to your library"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-1 text-sm font-medium text-reader-fg/80 transition-colors hover:text-reader-accent focus-visible:text-reader-accent focus-visible:outline-none"
        >
          <BackIcon />
          <span className="hidden sm:inline">Library</span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg leading-tight font-semibold wrap-anywhere text-reader-fg">{title}</h1>
          {subtitle ? <p className="text-sm wrap-anywhere text-reader-fg/80">{subtitle}</p> : null}
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-8">{children}</main>
    </div>
  );
}

function BackIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
