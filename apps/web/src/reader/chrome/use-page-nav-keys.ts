import { useEffect } from "react";

export function usePageNavKeys(options: { onPrev: () => void; onNext: () => void; enabled?: boolean }) {
  const { onPrev, onNext, enabled = true } = options;

  useEffect(() => {
    if (!enabled) return;

    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }

      switch (event.key) {
        case "ArrowLeft":
        case "PageUp":
          event.preventDefault();
          onPrev();
          break;
        case "ArrowRight":
        case "PageDown":
        case " ":
          event.preventDefault();
          onNext();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enabled, onPrev, onNext]);
}
