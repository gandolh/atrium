import { useEffect, useRef, useState } from "react";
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
  const busyRef = useRef(false);
  const generationRef = useRef(0);

  useEffect(() => {
    if (!rendition) return;

    const isChange = appliedRef.current === rendition;
    if (!isChange) {
      anchorRef.current = null;
      busyRef.current = false;
    } else {
      anchorRef.current = keepOrTakeAnchor(anchorRef.current, startCfi(rendition), busyRef.current);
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
    const generation = ++generationRef.current;
    const nudge = setTimeout(() => {
      const anchor = anchorRef.current;
      if (!anchor) {
        busyRef.current = false;
        return;
      }
      void redisplayAt(rendition, anchor.cfi, () => generationRef.current !== generation).finally(() => {
        if (generationRef.current !== generation) return;
        anchor.landed = startCfi(rendition);
        busyRef.current = false;
      });
    }, 180);
    return () => clearTimeout(nudge);
  }, [
    rendition,
    theme,
    isScroll,
    isNarrow,
    fontSettings.size,
    fontSettings.family,
    fontSettings.lineSpacing,
    fontSettings.margins,
  ]);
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

async function redisplayAt(rendition: Rendition, cfi: string, isStale: () => boolean): Promise<void> {
  try {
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
        return `${d.documentElement.scrollWidth}x${frameEl?.offsetWidth ?? 0}`;
      })
      .join(",");
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const started = performance.now();
  await Promise.all(docs().map((d) => d.fonts?.ready));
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
