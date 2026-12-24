import type { Rendition } from "epubjs";

interface ShownText {
  document?: Document;
  cfiFromRange(range: Range): string;
}

/** Where the reader is: the place that is saved, and the one that is kept while the text is laid out again. Scroll view
 * reads its own top line, since epub.js names a paragraph's start there when only the paragraph's last line is left on
 * screen. */
export function placeNow(rendition: Rendition): string | null {
  return (isScrolled(rendition) ? topLine(rendition) : null) ?? start(rendition);
}

export function isScrolled(rendition: Rendition): boolean {
  return (rendition as unknown as { settings?: { flow?: string } }).settings?.flow === "scrolled";
}

/** The last place epub.js told of. It outlives the views, which a resize clears. */
export function reportedStart(rendition: Rendition): string | null {
  const reported = rendition.location as unknown as { start?: { cfi?: string } } | undefined;
  return reported?.start?.cfi ?? null;
}

function start(rendition: Rendition): string | null {
  try {
    const loc = rendition.currentLocation() as unknown as { start?: { cfi?: string } };
    return loc?.start?.cfi ?? null;
  } catch {
    return null;
  }
}

/** The first character of the first line that reaches below the view's top edge. None where a page without text is at the
 * top, or where no line is in the view: the next line may be a chapter further on. */
function topLine(rendition: Rendition): string | null {
  try {
    for (const text of rendition.getContents() as unknown as ShownText[]) {
      const frame = text.document?.defaultView?.frameElement;
      const view = frame?.closest(".epub-container");
      if (!text.document || !frame || !view) continue;
      const at = frame.getBoundingClientRect();
      const box = view.getBoundingClientRect();
      if (at.bottom <= box.top + 1) continue;
      const line = firstLineBelow(text.document, box.top - at.top + 1);
      if (line) return line.top + at.top < box.bottom ? text.cfiFromRange(line.start) : null;
      if ((text.document.body.textContent ?? "").trim() === "") return null;
    }
  } catch {
    /* no text is shown */
  }
  return null;
}

function firstLineBelow(doc: Document, edge: number): { start: Range; top: number } | null {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if ((node.textContent ?? "").trim() === "") continue;
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.height === 0 || box.bottom <= edge) continue;
    // The text from the node's start reaches below the edge with the first character of that line, and from there on.
    let low = 1;
    let high = length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      range.setStart(node, 0);
      range.setEnd(node, middle);
      if (range.getBoundingClientRect().bottom > edge) high = middle;
      else low = middle + 1;
    }
    range.setStart(node, low - 1);
    range.setEnd(node, low);
    const { top } = range.getBoundingClientRect();
    range.collapse(true);
    return { start: range, top };
  }
  return null;
}

/** A place shown while the text is still being laid out lands early. This shows it again once the layout holds. */
export async function showAgain(
  rendition: Rendition,
  isStale: () => boolean,
  show: () => Promise<void> | void,
): Promise<void> {
  await settledLayout(rendition, isStale);
  if (!isStale()) await show();
}

/** A text's fonts are loaded, or epub.js has dropped the text. A dropped text never says that its fonts are ready. */
function fontsReadyOrGone(text: Document): Promise<void> {
  return new Promise((resolve) => {
    let waiting = true;
    const done = () => {
      waiting = false;
      resolve();
    };
    if (!text.fonts) return done();
    void text.fonts.ready.then(done, done);
    const look = () => {
      if (!waiting) return;
      if (text.defaultView) requestAnimationFrame(look);
      else done();
    };
    look();
  });
}

const STABLE_FRAMES = 6;
const SETTLE_CAP_MS = 2000;

async function settledLayout(rendition: Rendition, isStale: () => boolean): Promise<void> {
  const docs = (): Document[] =>
    (rendition.getContents() as unknown as { document?: Document }[])
      .map((c) => c.document)
      .filter((d): d is Document => !!d);
  const signature = () =>
    docs()
      .map((d) => {
        const frameEl = d.defaultView?.frameElement as HTMLElement | null | undefined;
        const page = d.documentElement;
        return `${page.scrollWidth}x${page.scrollHeight}x${frameEl?.offsetWidth ?? 0}x${frameEl?.offsetHeight ?? 0}`;
      })
      .join(",");
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const started = performance.now();
  await Promise.all(docs().map(fontsReadyOrGone));
  let last = signature();
  let still = 0;
  while (still < STABLE_FRAMES && performance.now() - started < SETTLE_CAP_MS) {
    await frame();
    if (isStale()) return;
    const now = signature();
    if (now === last && docs().every((d) => d.fonts?.status !== "loading")) still += 1;
    else {
      still = 0;
      last = now;
    }
  }
}
