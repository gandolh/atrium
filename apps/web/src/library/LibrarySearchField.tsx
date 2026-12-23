import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { SearchIcon } from "../components/places";

export function LibrarySearchField({
  value,
  onChange,
  resultsSummary,
}: {
  value: string;
  onChange: (next: string) => void;
  resultsSummary?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const alreadyTyping = tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable === true;
      if (alreadyTyping) return;
      e.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function onKeyDownInput(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onChange("");
    inputRef.current?.blur();
  }

  const showHint = !focused && value.length === 0;
  const showClear = value.length > 0;

  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-variant">
        <SearchIcon />
      </span>
      <input
        ref={inputRef}
        type="text"
        role="searchbox"
        aria-label="Search your library"
        placeholder="Search title, author, series…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDownInput}
        className="h-11 w-full rounded-card border border-outline bg-paper-raised pr-12 pl-10 font-ui text-ui font-normal text-ink transition-colors duration-200 ease-paper placeholder:text-ink-variant focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:h-12 max-[820px]:text-input-phone"
      />
      <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
        {showClear ? (
          <button
            type="button"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="pointer-events-auto rounded-sm px-1 py-0.5 font-ui text-micro font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            Clear
          </button>
        ) : showHint ? (
          <span
            aria-hidden
            className="grid h-[22px] min-w-6 place-items-center rounded-sm border border-line bg-paper-low px-2 font-ui text-micro text-ink-variant max-[820px]:hidden"
          >
            /
          </span>
        ) : null}
      </div>
      {resultsSummary && (
        <p role="status" aria-live="polite" className="sr-only">
          {resultsSummary}
        </p>
      )}
    </div>
  );
}
