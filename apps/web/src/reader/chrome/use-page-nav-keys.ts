import { useEffect } from "react";

// What Space presses, and what holds it while it is open.
const SPACE_IS_THEIRS =
  'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], ' +
  '[role="tab"], [role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]';
const ARROWS_ARE_THEIRS = '[role="slider"], [role="spinbutton"], [role="combobox"], [role="listbox"]';

function isField(target: HTMLElement): boolean {
  if (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
  return (
    target.tagName === "INPUT" && !["button", "submit", "reset", "checkbox"].includes((target as HTMLInputElement).type)
  );
}

// Whether a key turns a page, for the page's own keys and for those pressed in a book's frame.
export function pageTurnFor(event: KeyboardEvent): "prev" | "next" | null {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return null;
  const space = event.key === " ";
  const turn =
    event.key === "ArrowLeft" || event.key === "PageUp"
      ? "prev"
      : space || event.key === "ArrowRight" || event.key === "PageDown"
        ? "next"
        : null;
  // A frame's elements are of its own window's classes, so `instanceof Element` would miss them.
  const target = event.target as HTMLElement | null;
  if (!turn || !target?.closest) return turn;
  if (isField(target)) return null;
  if (space) return target.tagName === "INPUT" || target.closest(SPACE_IS_THEIRS) ? null : turn;
  return target.closest(ARROWS_ARE_THEIRS) ? null : turn;
}

export function usePageNavKeys(options: { onPrev: () => void; onNext: () => void; enabled?: boolean }) {
  const { onPrev, onNext, enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;

    const handler = (event: KeyboardEvent) => {
      const turn = pageTurnFor(event);
      if (!turn) return;
      event.preventDefault();
      if (turn === "prev") onPrev();
      else onNext();
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled, onPrev, onNext]);
}
