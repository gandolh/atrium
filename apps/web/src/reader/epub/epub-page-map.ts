import ePub from "epubjs";
import type { Rendition } from "epubjs";

export interface EpubPageMap {
  offsets: number[];
  counts: number[];
  total: number;
}

export interface StageSize {
  width: number;
  height: number;
}

interface DisplayedLoc {
  start?: {
    index?: number;
    cfi?: string;
    displayed?: { page?: number; total?: number };
  };
}

function readLoc(rendition: Rendition): DisplayedLoc | null {
  try {
    return rendition.currentLocation() as unknown as DisplayedLoc;
  } catch {
    return null;
  }
}

export function stageSize(rendition: Rendition): StageSize {
  const m = rendition as unknown as {
    manager?: {
      layout?: { width?: number; height?: number; pageWidth?: number };
      stage?: { stageSize?: () => { width?: number; height?: number } };
    };
  };
  const s = m.manager?.stage?.stageSize?.();
  const width = m.manager?.layout?.pageWidth ?? m.manager?.layout?.width ?? s?.width ?? -1;
  const height = m.manager?.layout?.height ?? s?.height ?? -1;
  return { width, height };
}

const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 40)));

export async function settledStageSize(rendition: Rendition): Promise<StageSize> {
  let last: StageSize = { width: -1, height: -1 };
  for (let i = 0; i < 25; i++) {
    const s = stageSize(rendition);
    if (s.width > 0 && s.width === last.width && s.height === last.height) return s;
    last = s;
    await raf();
  }
  return last;
}

export async function buildPageMapDetached(
  data: ArrayBuffer,
  size: StageSize,
  applyStyles: (rendition: Rendition) => void,
  onProgress?: (done: number, total: number) => void,
): Promise<EpubPageMap> {
  if (size.width <= 1 || size.height <= 1) {
    return { offsets: [0], counts: [1], total: 1 };
  }

  const width = Math.round(size.width);
  const height = Math.round(size.height);

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  Object.assign(container.style, {
    position: "fixed",
    left: "-99999px",
    top: "0px",
    width: `${width}px`,
    height: `${height}px`,
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.appendChild(container);

  const book = ePub(data);
  let rendition: Rendition | null = null;
  try {
    rendition = book.renderTo(container, {
      flow: "paginated",
      spread: "none",
      width,
      height,
    });
    applyStyles(rendition);
    await rendition.display();
    await book.ready;

    const spine = book.spine as unknown as {
      spineItems?: Array<{ index?: number; href: string }>;
    };
    const items = spine.spineItems ?? [];

    const counts: number[] = [];
    let maxIndex = 0;
    for (let i = 0; i < items.length; i++) {
      const section = items[i];
      if (section === undefined) continue;
      const idx = typeof section.index === "number" ? section.index : i;
      maxIndex = Math.max(maxIndex, idx);

      await rendition.display(section.href);
      const total = readLoc(rendition)?.start?.displayed?.total;
      counts[idx] = Number.isFinite(total) && (total as number) > 0 ? (total as number) : 1;

      onProgress?.(i + 1, items.length);
    }

    const offsets: number[] = [];
    let acc = 0;
    for (let i = 0; i <= maxIndex; i++) {
      offsets[i] = acc;
      acc += counts[i] ?? 1;
    }

    return { offsets, counts, total: Math.max(acc, 1) };
  } finally {
    try {
      rendition?.destroy();
    } catch {
      /* best-effort cleanup */
    }
    try {
      (book as unknown as { destroy(): void }).destroy();
    } catch {
      /* best-effort cleanup */
    }
    container.remove();
  }
}

export interface LocationLike {
  start?: { index?: number; displayed?: { page?: number } };
}

export function bookPageFromLocation(loc: LocationLike | null | undefined, map: EpubPageMap): number | null {
  const idx = loc?.start?.index;
  if (typeof idx !== "number") return null;
  const displayedPage = loc?.start?.displayed?.page ?? 1;
  const offset = map.offsets[idx] ?? 0;
  return Math.min(Math.max(offset + displayedPage, 1), map.total);
}
