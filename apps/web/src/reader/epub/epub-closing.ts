import type { Rendition } from "epubjs";

interface Starting {
  manager?: { rendered?: boolean };
  q: { clear(): void };
}

/**
 * epub.js starts in steps, one a frame, and closing it between two of them fails: its manager takes a listener off a
 * container that it doesn't have yet, and the steps that are left ask a book that is gone. So a rendition that is closed
 * before its manager has rendered lets go of both first. One that has rendered closes as epub.js does it.
 */
export function canCloseWhileStarting(rendition: Rendition): void {
  const inside = rendition as unknown as Starting;
  const close = rendition.destroy.bind(rendition);
  rendition.destroy = () => {
    if (!inside.manager?.rendered) {
      inside.q.clear();
      inside.manager = undefined;
    }
    close();
  };
}
