import { useCallback, useEffect, useRef, useState } from "react";
import type { Rendition } from "epubjs";

import { useReaderStore } from "../../store/reader-store";
import { useResolvedTheme, type ResolvedTheme } from "../chrome/use-apply-theme";
import { themePalette } from "../../lib/tokens";
import { fontStackFor } from "./EpubSettings";

import nrLatin400 from "@fontsource/newsreader/files/newsreader-latin-400-normal.woff2?url";
import nrLatinExt400 from "@fontsource/newsreader/files/newsreader-latin-ext-400-normal.woff2?url";
import nrLatin400Italic from "@fontsource/newsreader/files/newsreader-latin-400-italic.woff2?url";
import nrLatinExt400Italic from "@fontsource/newsreader/files/newsreader-latin-ext-400-italic.woff2?url";
import nrLatin500 from "@fontsource/newsreader/files/newsreader-latin-500-normal.woff2?url";
import nrLatinExt500 from "@fontsource/newsreader/files/newsreader-latin-ext-500-normal.woff2?url";
import nrLatin600 from "@fontsource/newsreader/files/newsreader-latin-600-normal.woff2?url";
import nrLatinExt600 from "@fontsource/newsreader/files/newsreader-latin-ext-600-normal.woff2?url";
import arLatin400 from "@fontsource/archivo/files/archivo-latin-400-normal.woff2?url";
import arLatinExt400 from "@fontsource/archivo/files/archivo-latin-ext-400-normal.woff2?url";
import arLatin400Italic from "@fontsource/archivo/files/archivo-latin-400-italic.woff2?url";
import arLatinExt400Italic from "@fontsource/archivo/files/archivo-latin-ext-400-italic.woff2?url";
import arLatin600 from "@fontsource/archivo/files/archivo-latin-600-normal.woff2?url";
import arLatinExt600 from "@fontsource/archivo/files/archivo-latin-ext-600-normal.woff2?url";
import arLatin700 from "@fontsource/archivo/files/archivo-latin-700-normal.woff2?url";
import arLatinExt700 from "@fontsource/archivo/files/archivo-latin-ext-700-normal.woff2?url";

const EPUB_FONT_FACE_RULES = {
  "@font-face": [
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "400",
      src: `url(${nrLatin400}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "400",
      src: `url(${nrLatinExt400}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "italic",
      "font-weight": "400",
      src: `url(${nrLatin400Italic}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "italic",
      "font-weight": "400",
      src: `url(${nrLatinExt400Italic}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "500",
      src: `url(${nrLatin500}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "500",
      src: `url(${nrLatinExt500}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "600",
      src: `url(${nrLatin600}) format('woff2')`,
    },
    {
      "font-family": "'Newsreader'",
      "font-style": "normal",
      "font-weight": "600",
      src: `url(${nrLatinExt600}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "400",
      src: `url(${arLatin400}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "400",
      src: `url(${arLatinExt400}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "italic",
      "font-weight": "400",
      src: `url(${arLatin400Italic}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "italic",
      "font-weight": "400",
      src: `url(${arLatinExt400Italic}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "600",
      src: `url(${arLatin600}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "600",
      src: `url(${arLatinExt600}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "700",
      src: `url(${arLatin700}) format('woff2')`,
    },
    {
      "font-family": "'Archivo'",
      "font-style": "normal",
      "font-weight": "700",
      src: `url(${arLatinExt700}) format('woff2')`,
    },
  ],
};

export function themeRules(
  theme: ResolvedTheme,
  lineSpacing: number,
  margins: number,
  isScroll = false,
  isNarrow = false,
) {
  const c = themePalette(theme);
  return {
    ...EPUB_FONT_FACE_RULES,
    // iOS Safari auto-inflates text sized against a block's width. epub.js lays
    // every page out as columns inside ONE very wide iframe (thousands of px),
    // so iOS massively inflates the font → lines overflow the visible column
    // and get clipped on the right (only on real iPhones, not desktop/WebKit).
    // Pin text-size-adjust to 100% on the root to disable that inflation.
    "html, body": {
      "-webkit-text-size-adjust": "100% !important",
      "text-size-adjust": "100% !important",
      ...(isScroll ? { "overflow-x": "hidden !important" } : {}),
    },
    body: {
      background: `${c.bg} !important`,
      color: `${c.fg} !important`,
      "line-height": `${lineSpacing} !important`,
      "padding-left": `${margins}px !important`,
      "padding-right": `${margins}px !important`,
      "-webkit-hyphens": "auto",
      hyphens: "auto",
    },
    "p, div, span, h1, h2, h3, h4, h5, h6, li, blockquote, td, th": {
      color: `${c.fg} !important`,
    },
    ...(isNarrow
      ? {
          "p, li, blockquote, dd": {
            "text-align": "left !important",
          },
        }
      : {}),
    a: { color: `${c.accent} !important` },
    img: {
      "max-width": "100% !important",
      ...(isScroll ? {} : { "max-height": "94vh !important" }),
      height: "auto",
      "object-fit": "contain",
      display: "block",
      "margin-left": "auto",
      "margin-right": "auto",
    },
    svg: {
      "max-width": "100% !important",
      ...(isScroll ? {} : { "max-height": "94vh !important" }),
    },
  };
}

const NARROW_QUERY = "(max-width: 520px)";

export function useEpubTheme(rendition: Rendition | null) {
  const theme = useResolvedTheme();
  const fontSettings = useReaderStore((s) => s.fontSettings);
  const isScroll = useReaderStore((s) => s.pageMode === "scroll");
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const appliedRef = useRef<Rendition | null>(null);
  const anchorRef = useRef<{ cfi: string; landed: string | null } | null>(null);
  const topLineRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const generationRef = useRef(0);
  const nudgeRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const forgetNudge = useCallback(() => clearTimeout(nudgeRef.current), []);
  // The kept place is shown again 180 ms after the last change, whether a setting or the size changed.
  const showAnchorSoon = useCallback((shown: Rendition) => {
    const generation = ++generationRef.current;
    clearTimeout(nudgeRef.current);
    nudgeRef.current = setTimeout(() => {
      const anchor = anchorRef.current;
      if (!anchor) {
        busyRef.current = false;
        return;
      }
      void redisplayAt(shown, anchor.cfi, () => generationRef.current !== generation).finally(() => {
        if (generationRef.current !== generation) return;
        anchor.landed = placeNow(shown);
        topLineRef.current = anchor.landed;
        busyRef.current = false;
      });
    }, 180);
  }, []);

  useEffect(() => {
    if (!rendition) return;

    const isChange = appliedRef.current === rendition;
    if (!isChange) {
      anchorRef.current = null;
      busyRef.current = false;
    } else {
      anchorRef.current = keepOrTakeAnchor(anchorRef.current, placeNow(rendition), busyRef.current);
      busyRef.current = true;
    }

    const themeName = `reader-${theme}${isNarrow ? "-narrow" : ""}`;
    rendition.themes.register(
      themeName,
      themeRules(theme, fontSettings.lineSpacing, fontSettings.margins, isScroll, isNarrow),
    );
    rendition.themes.select(themeName);

    rendition.themes.fontSize(`${fontSettings.size}px`);
    rendition.themes.font(fontStackFor(fontSettings.family));

    if (!isChange) {
      appliedRef.current = rendition;
      return;
    }
    showAnchorSoon(rendition);
    return forgetNudge;
  }, [
    rendition,
    theme,
    isScroll,
    isNarrow,
    fontSettings.size,
    fontSettings.family,
    fontSettings.lineSpacing,
    fontSettings.margins,
    showAnchorSoon,
    forgetNudge,
  ]);

  useEffect(() => {
    if (!rendition) return;
    const scrolled = isScrolled(rendition);
    // In scroll view the top line is read at every settled scroll: after a resize there is no text left to read it from.
    const onRelocated = () => {
      topLineRef.current = topLineCfi(rendition) ?? topLineRef.current;
    };
    // epub.js has cleared its views by now and shows the start of its page next, a little earlier each time. The
    // place to keep is the last one it reported, or in scroll view the last top line.
    const onResized = () => {
      if (appliedRef.current !== rendition) return;
      const reported = reportedStartCfi(rendition);
      const current = scrolled ? (topLineRef.current ?? reported) : reported;
      anchorRef.current = keepOrTakeAnchor(anchorRef.current, current, busyRef.current);
      busyRef.current = true;
      showAnchorSoon(rendition);
    };
    topLineRef.current = scrolled ? topLineCfi(rendition) : null;
    if (scrolled) rendition.on("relocated", onRelocated);
    rendition.on("resized", onResized);
    return () => {
      rendition.off("relocated", onRelocated);
      rendition.off("resized", onResized);
      forgetNudge();
    };
  }, [rendition, showAnchorSoon, forgetNudge]);
}

function keepOrTakeAnchor(
  previous: { cfi: string; landed: string | null } | null,
  currentStart: string | null,
  busy: boolean,
): { cfi: string; landed: string | null } | null {
  if (previous && (busy || previous.landed === currentStart)) return previous;
  return currentStart ? { cfi: currentStart, landed: null } : null;
}

function startCfi(rendition: Rendition): string | null {
  try {
    const loc = rendition.currentLocation() as unknown as { start?: { cfi?: string } };
    return loc?.start?.cfi ?? null;
  } catch {
    return null;
  }
}

function reportedStartCfi(rendition: Rendition): string | null {
  const reported = rendition.location as unknown as { start?: { cfi?: string } } | undefined;
  return reported?.start?.cfi ?? null;
}

function isScrolled(rendition: Rendition): boolean {
  return (rendition as unknown as { settings?: { flow?: string } }).settings?.flow === "scrolled";
}

/** Where the reader is. Scroll view reads its own top line, since epub.js names a paragraph's start there when only
 * the paragraph's last line is left on screen. */
function placeNow(rendition: Rendition): string | null {
  return isScrolled(rendition) ? topLineCfi(rendition) : startCfi(rendition);
}

interface ShownText {
  document?: Document;
  cfiFromRange(range: Range): string;
}

/** Scroll view: the first character of the first line that reaches below the view's top edge. */
function topLineCfi(rendition: Rendition): string | null {
  try {
    for (const text of rendition.getContents() as unknown as ShownText[]) {
      const frame = text.document?.defaultView?.frameElement;
      const view = frame?.closest(".epub-container");
      if (!text.document || !frame || !view) continue;
      const edge = view.getBoundingClientRect().top - frame.getBoundingClientRect().top + 1;
      const start = firstLineBelow(text.document, edge);
      if (start) return text.cfiFromRange(start);
    }
  } catch {
    /* no text is shown */
  }
  return null;
}

function firstLineBelow(doc: Document, edge: number): Range | null {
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
    range.collapse(true);
    return range;
  }
  return null;
}

async function redisplayAt(rendition: Rendition, cfi: string, isStale: () => boolean): Promise<void> {
  try {
    // First in line behind what epub.js is still showing: clearing under a text that is loading leaves its queue stuck.
    await rendition.display(cfi);
    if (isStale()) return;
    (rendition as unknown as { clear(): void }).clear();
    await rendition.display(cfi);
    if (isStale()) return;
    await settledLayout(rendition, isStale);
    if (isStale()) return;
    await rendition.display(cfi);
  } catch {
    /* repaint nudge is best-effort */
  }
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

export async function settledLayout(rendition: Rendition, isStale: () => boolean): Promise<void> {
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
