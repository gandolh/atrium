import { useCallback, useEffect, useRef, useState } from "react";
import type { Rendition } from "epubjs";

import { useReaderStore } from "../../store/reader-store";
import { useResolvedTheme, type ResolvedTheme } from "../chrome/use-apply-theme";
import { themePalette } from "../../lib/tokens";
import { isScrolled, placeNow, reportedStart, showAgain } from "./epub-place";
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

/** Sets the book's text as the reader wants it and keeps the place while the text is laid out again. A move of the
 * reader's own goes through the function it returns: it runs at once, or from the kept place once that is shown again.
 * Made any sooner, the place would undo it, and epub.js would count too few pages and turn to the next chapter. */
export function useEpubTheme(rendition: Rendition | null): (move: () => void) => void {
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
  const waitingMovesRef = useRef<(() => void)[]>([]);
  const scrolledRef = useRef(0);
  const isFingerDownRef = useRef<() => boolean>(() => false);
  const generationRef = useRef(0);
  const nudgeRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const forgetNudge = useCallback(() => clearTimeout(nudgeRef.current), []);
  const endBusy = useCallback(() => {
    busyRef.current = false;
    for (const move of waitingMovesRef.current.splice(0)) move();
  }, []);
  // The kept place is shown again 180 ms after the last change, whether a setting or the size changed.
  const showAnchorSoon = useCallback(
    (shown: Rendition) => {
      const generation = ++generationRef.current;
      clearTimeout(nudgeRef.current);
      nudgeRef.current = setTimeout(() => {
        const anchor = anchorRef.current;
        if (!anchor) {
          scrolledRef.current = 0;
          return endBusy();
        }
        const isStale = () => generationRef.current !== generation;
        void redisplayAt(shown, anchor.cfi, isStale, () => isFingerDownRef.current()).finally(() => {
          if (generationRef.current !== generation) return;
          anchor.landed = placeNow(shown);
          scrollOn(shown, scrolledRef.current);
          scrolledRef.current = 0;
          topLineRef.current = placeNow(shown);
          endBusy();
        });
      }, 180);
    },
    [endBusy],
  );

  useEffect(() => {
    if (!rendition) return;

    const isChange = appliedRef.current === rendition;
    if (!isChange) {
      anchorRef.current = null;
      busyRef.current = false;
      waitingMovesRef.current = [];
      scrolledRef.current = 0;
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
      topLineRef.current = placeNow(rendition) ?? topLineRef.current;
    };
    // epub.js has cleared its views by now and shows the start of its page next, a little earlier each time. The
    // place to keep is the last one it reported, or in scroll view the last top line.
    const onResized = () => {
      if (appliedRef.current !== rendition) return;
      const reported = reportedStart(rendition);
      const current = scrolled ? (topLineRef.current ?? reported) : reported;
      anchorRef.current = keepOrTakeAnchor(anchorRef.current, current, busyRef.current);
      busyRef.current = true;
      showAnchorSoon(rendition);
    };
    topLineRef.current = scrolled ? placeNow(rendition) : null;
    if (scrolled) rendition.on("relocated", onRelocated);
    rendition.on("resized", onResized);
    return () => {
      rendition.off("relocated", onRelocated);
      rendition.off("resized", onResized);
      forgetNudge();
    };
  }, [rendition, showAnchorSoon, forgetNudge]);

  // In scroll view the browser scrolls by itself and can't be told to wait, so the kept place undoes it.
  useEffect(() => {
    if (!rendition || !isScrolled(rendition)) return;
    const { isFingerDown, stop } = listenToScrolls(rendition, (by) => {
      if (busyRef.current) scrolledRef.current += by;
    });
    isFingerDownRef.current = isFingerDown;
    return () => {
      isFingerDownRef.current = () => false;
      stop();
    };
  }, [rendition]);

  return useCallback((move: () => void) => {
    if (busyRef.current) waitingMovesRef.current.push(move);
    else move();
  }, []);
}

interface Text {
  document?: Document;
}

/** Tells how many pixels down the reader moves the text with the wheel or a finger. What a text hears stays in its
 * frame, so each one is listened to, and so is the view around them: a resize clears it for a moment. */
function listenToScrolls(rendition: Rendition, moved: (by: number) => void) {
  // Firefox gives the distance in pixels too, as long as nobody reads its deltaMode. With Ctrl the wheel zooms.
  const onWheel = (event: Event) => {
    const { deltaY, ctrlKey } = event as WheelEvent;
    if (!ctrlKey) moved(deltaY);
  };
  // The text moves under the finger, and its own coordinates with it. The screen's don't. Two fingers zoom.
  let finger: { at: number | null; on: Element } | null = null;
  const onTouch = (event: Event) => {
    const { type, touches, changedTouches, target } = event as TouchEvent;
    const from = finger?.at ?? null;
    const to = changedTouches[0]?.screenY;
    if (type !== "touchstart" && from !== null && to !== undefined) moved(from - to);
    const at = touches.length === 1 ? (touches[0]?.screenY ?? null) : null;
    finger = touches.length > 0 ? { at, on: target as Element } : null;
  };
  // A finger on a text that is gone is never heard to lift.
  const isFingerDown = () => finger !== null && finger.on.isConnected && finger.on.ownerDocument.defaultView !== null;

  const listeners = {
    wheel: onWheel,
    touchstart: onTouch,
    touchmove: onTouch,
    touchend: onTouch,
    touchcancel: onTouch,
  };
  const places = (text: Text) => [text.document, text.document?.defaultView?.frameElement?.closest(".epub-container")];
  const listen = (text: Text) => {
    for (const place of places(text))
      for (const [type, listener] of Object.entries(listeners))
        place?.addEventListener(type, listener, { passive: true });
  };
  const texts = () => rendition.getContents() as unknown as Text[];
  rendition.hooks.content.register(listen);
  texts().forEach(listen);
  const stop = () => {
    rendition.hooks.content.deregister(listen);
    for (const place of texts().flatMap(places))
      for (const [type, listener] of Object.entries(listeners)) place?.removeEventListener(type, listener);
  };
  return { isFingerDown, stop };
}

function scrollOn(rendition: Rendition, by: number): void {
  const { manager } = rendition as unknown as { manager?: { container?: HTMLElement } };
  if (manager?.container && by !== 0) manager.container.scrollTop += by;
}

function keepOrTakeAnchor(
  previous: { cfi: string; landed: string | null } | null,
  currentStart: string | null,
  busy: boolean,
): { cfi: string; landed: string | null } | null {
  if (previous && (busy || previous.landed === currentStart)) return previous;
  return currentStart ? { cfi: currentStart, landed: null } : null;
}

async function redisplayAt(
  rendition: Rendition,
  cfi: string,
  isStale: () => boolean,
  isFingerDown: () => boolean,
): Promise<void> {
  const fingerIsUp = async () => {
    while (isFingerDown() && !isStale()) await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  try {
    // First in line behind what epub.js is still showing: clearing under a text that is loading leaves its queue stuck.
    await rendition.display(cfi);
    // A finger that is on the text isn't heard any more once the text is cleared, and one that goes on after the place
    // is shown would be counted in part. So both times it lifts first.
    await fingerIsUp();
    if (isStale()) return;
    (rendition as unknown as { clear(): void }).clear();
    await rendition.display(cfi);
    if (isStale()) return;
    await showAgain(rendition, isStale, async () => {
      await fingerIsUp();
      if (!isStale()) await rendition.display(cfi);
    });
  } catch {
    /* repaint nudge is best-effort */
  }
}
