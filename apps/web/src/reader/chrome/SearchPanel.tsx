import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Drawer, DrawerClose, DrawerPopup, DrawerTitle } from "../../components/ui/Drawer";
import { CloseIcon } from "../../components/ui/icons";
import type { SearchMatch, SearchProvider } from "./search-seam";
import { useChromeHold } from "./use-auto-hide-chrome";

export function SearchPanel({
  open,
  onOpenChange,
  provider,
  onJump,
  title = "Search",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: SearchProvider;
  onJump: (match: SearchMatch, query: string) => void;
  title?: string;
}) {
  useChromeHold(open);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchMatch[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [executedQuery, setExecutedQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setResults(null);
      setSearching(false);
    }
  }

  useEffect(() => {
    if (!open) {
      runIdRef.current += 1;
      return;
    }
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const runSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      return;
    }
    const runId = ++runIdRef.current;
    setExecutedQuery(trimmed);
    setSearching(true);
    try {
      const matches = await provider.search(trimmed);
      if (runId !== runIdRef.current) return;
      setResults(matches);
    } catch {
      if (runId !== runIdRef.current) return;
      setResults([]);
    } finally {
      if (runId === runIdRef.current) setSearching(false);
    }
  }, [query, provider]);

  const onSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      void runSearch();
    },
    [runSearch],
  );

  const onSelect = useCallback(
    (match: SearchMatch) => {
      onJump(match, executedQuery);
      onOpenChange(false);
    },
    [onJump, onOpenChange, executedQuery],
  );

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right" disablePointerDismissal>
      <DrawerPopup
        swipeDirection="right"
        className="flex w-[85vw] max-w-sm flex-col border-l border-reader-border bg-reader-bg text-reader-fg shadow-l1"
      >
        <div className="flex items-center justify-between border-b border-reader-border px-4 py-3">
          <DrawerTitle className="text-base font-semibold">{title}</DrawerTitle>
          <DrawerClose
            aria-label="Close search"
            className="grid h-8 w-8 place-items-center rounded-card text-reader-fg/80 hover:bg-reader-surface"
          >
            <CloseIcon />
          </DrawerClose>
        </div>

        <form onSubmit={onSubmit} className="border-b border-reader-border px-4 py-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search in book…"
              className="min-w-0 flex-1 rounded-card border border-reader-border bg-reader-surface px-3 py-1.5 text-sm text-reader-fg outline-none focus-visible:ring-2 focus-visible:ring-reader-accent max-[820px]:text-input-phone"
            />
            <button
              type="submit"
              disabled={searching || query.trim().length === 0}
              className="shrink-0 rounded-card bg-ink-fill px-3 py-1.5 text-sm font-medium text-on-ink-fill transition disabled:opacity-40"
            >
              {searching ? "…" : "Go"}
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto px-2 py-2">
          {!searching && results === null && (
            <p className="px-2 py-4 text-sm text-reader-fg/80">
              Search the whole book. Results are grouped by chapter.
            </p>
          )}
          {searching && (
            <p className="px-2 py-4 text-sm text-reader-fg/80 motion-safe:animate-pulse">Searching the whole book…</p>
          )}
          {!searching && results !== null && results.length === 0 && (
            <p className="px-2 py-4 text-sm text-reader-fg/80">No matches for “{executedQuery}”.</p>
          )}
          {!searching && results !== null && results.length > 0 && (
            <>
              <p className="px-2 pt-1 pb-1 text-xs text-reader-fg/80">
                {results.length} {results.length === 1 ? "result" : "results"}
              </p>
              <ul>
                {results.map((match, i) => {
                  const showGroup = match.label && match.label !== results[i - 1]?.label;
                  return (
                    <li key={i}>
                      {showGroup && (
                        <p className="truncate px-2 pt-3 pb-1 text-xs font-medium text-reader-fg/80">{match.label}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelect(match)}
                        className="block w-full rounded-card px-2 py-2 text-left text-sm text-reader-fg/85 hover:bg-reader-surface"
                      >
                        <span className="line-clamp-3 text-reader-fg/85">
                          {emphasizeQuery(match.excerpt, executedQuery)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </DrawerPopup>
    </Drawer>
  );
}

function emphasizeQuery(excerpt: string, query: string) {
  const q = query.trim();
  if (!q) return excerpt;
  const haystack = excerpt.toLowerCase();
  const needle = q.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let idx = haystack.indexOf(needle);
  if (idx === -1) return excerpt;
  while (idx !== -1) {
    if (idx > from) parts.push(excerpt.slice(from, idx));
    parts.push(
      <strong key={idx} className="font-semibold text-reader-fg">
        {excerpt.slice(idx, idx + needle.length)}
      </strong>,
    );
    from = idx + needle.length;
    idx = haystack.indexOf(needle, from);
  }
  if (from < excerpt.length) parts.push(excerpt.slice(from));
  return parts;
}
