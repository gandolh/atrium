import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import type { PDFDocumentProxy } from "pdfjs-dist";

import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

import "./pdf-worker";

import type { LibraryBook } from "@ebook-reader/shared";
import { openingLocation, useReaderStore } from "../../store/reader-store";
import {
  ConvertControl,
  HomeButton,
  PageNav,
  PageJumpInput,
  PageModeToggle,
  ProgressRail,
  ReaderHeader,
  ReaderToolbar,
  resolveSwipe,
  resolveTapZone,
  SearchPanel,
  SettingsPopover,
  ThemePicker,
  ToolbarButton,
  TocDrawer,
  type RailTick,
  type SearchMatch,
  type TocEntry,
  useApplyTheme,
  useResolvedTheme,
  useAutoHideChrome,
  useChromeToggle,
  usePageNavKeys,
} from "../chrome";
import { PdfNavControls, PdfPhoneSettings, PdfViewControls } from "./PdfControls";
import { usePdfOutline } from "./use-pdf-outline";
import { createPdfSearchProvider } from "./pdf-search";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.2;

const PDF_SCROLL_WINDOW_BEFORE = 2;
const PDF_SCROLL_WINDOW_AFTER = 3;
const PDF_EST_PAGE_HEIGHT = 800;

const DOCUMENT_OPTIONS = {} as const;

export function PdfReader({ file, book }: { file: File; book?: LibraryBook | null }) {
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLocation = useReaderStore((s) => s.currentLocation);
  const setCurrentLocation = useReaderStore((s) => s.setCurrentLocation);
  const zoom = useReaderStore((s) => s.zoom);
  const setZoom = useReaderStore((s) => s.setZoom);
  const theme = useResolvedTheme();
  const setTheme = useReaderStore((s) => s.setTheme);
  const chromeVisible = useReaderStore((s) => s.chromeVisible);
  const pageMode = useReaderStore((s) => s.pageMode);
  const isScroll = pageMode === "scroll";

  // A file has as many pages as it says itself. Until it does, the number of another version cuts no page of this one.
  const [counted, setCounted] = useState<{ file: File; numPages: number } | null>(null);
  const numPages = counted?.file === file ? counted.numPages : null;
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  // Known a moment after the number of pages. Scroll view goes to its page once more then, because the pages above it
  // have their height by that time.
  const [measured, setMeasured] = useState<{ doc: PDFDocumentProxy; aspect: number } | null>(null);
  const pageAspect = measured?.doc === pdfDoc ? measured.aspect : null;

  const slotRefs = useRef<Map<number, HTMLElement>>(new Map());
  const visibleTopsRef = useRef<Map<number, number>>(new Map());
  const suppressObserverRef = useRef(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightQuery, setHighlightQuery] = useState<string | null>(null);

  const inverted = theme === "dark";

  const currentPage = typeof currentLocation === "number" ? currentLocation : 1;

  useApplyTheme();
  useAutoHideChrome();

  useEffect(() => {
    const saved = openingLocation(useReaderStore.getState());
    setCurrentLocation(typeof saved === "number" && saved >= 1 ? saved : 1);
  }, [file, setCurrentLocation]);

  useEffect(() => {
    if (numPages && currentPage > numPages) setCurrentLocation(numPages);
  }, [numPages, currentPage, setCurrentLocation]);

  useEffect(() => {
    if (numPages && numPages > 0) {
      useReaderStore.getState().setProgressFraction(Math.min(currentPage / numPages, 1));
    }
    // Another version may open at the same page and have as many.
  }, [currentPage, numPages, pdfDoc]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onLoadSuccess = useCallback(
    (doc: PDFDocumentProxy) => {
      setCounted({ file, numPages: doc.numPages });
      setPdfDoc(doc);
    },
    [file],
  );

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    void pdfDoc
      .getPage(1)
      .then((page) => {
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 1 });
        if (viewport.width > 0) setMeasured({ doc: pdfDoc, aspect: viewport.height / viewport.width });
      })
      .catch(() => {
        /* estimate falls back to PDF_EST_PAGE_HEIGHT */
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  const tocEntries = usePdfOutline(pdfDoc);
  const hasToc = tocEntries.length > 0;

  const bookTitle = useMemo(() => file.name.replace(/\.pdf$/i, "").trim() || null, [file.name]);

  const currentChapter = useMemo(() => {
    let label: string | null = null;
    let best = 0;
    for (const e of tocEntries) {
      if (e.depth !== 0 || typeof e.target !== "number") continue;
      if (e.target <= currentPage && e.target >= best) {
        best = e.target;
        label = e.label;
      }
    }
    return label;
  }, [tocEntries, currentPage]);

  const railTicks = useMemo<RailTick[]>(() => {
    if (!numPages) return [];
    return tocEntries
      .filter((e) => e.depth === 0 && typeof e.target === "number")
      .map((e) => ({
        pct: (((e.target as number) - 1) / numPages) * 100,
        label: e.label,
      }));
  }, [tocEntries, numPages]);

  const registerSlot = useCallback(
    (page: number) => (el: HTMLDivElement | null) => {
      if (el) slotRefs.current.set(page, el);
      else slotRefs.current.delete(page);
    },
    [],
  );

  const scrollToPage = useCallback((page: number) => {
    const el = slotRefs.current.get(page);
    if (!el) return;
    suppressObserverRef.current = true;
    el.scrollIntoView({ block: "start" });
    window.setTimeout(() => {
      suppressObserverRef.current = false;
    }, 400);
  }, []);

  const [navDir, setNavDir] = useState<"fwd" | "back">("fwd");

  const goToPage = useCallback(
    (page: number) => {
      if (numPages === null) return;
      const clamped = Math.min(Math.max(page, 1), numPages);
      setNavDir(clamped >= currentPage ? "fwd" : "back");
      setCurrentLocation(clamped);
      if (isScroll) requestAnimationFrame(() => scrollToPage(clamped));
    },
    [numPages, setCurrentLocation, isScroll, scrollToPage, currentPage],
  );

  const onPrev = useCallback(() => goToPage(currentPage - 1), [currentPage, goToPage]);
  const onNext = useCallback(() => goToPage(currentPage + 1), [currentPage, goToPage]);

  const swipeStartRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (t) swipeStartRef.current = { x: t.screenX, y: t.screenY, at: performance.now() };
  }, []);
  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = swipeStartRef.current;
      swipeStartRef.current = null;
      if (!start || isScroll) return;
      const container = containerRef.current;
      if (container && container.scrollWidth > container.clientWidth + 1) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const action = resolveSwipe(t.screenX - start.x, t.screenY - start.y, performance.now() - start.at);
      if (action === "next") onNext();
      else if (action === "prev") onPrev();
    },
    [isScroll, onNext, onPrev],
  );

  const toggleChrome = useChromeToggle();
  const onContentClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!window.matchMedia("(pointer: coarse)").matches) return;
      const target = e.target as HTMLElement;
      if (target.closest("a, button, input")) return;
      if (window.getSelection()?.toString()) return;
      if (isScroll) {
        toggleChrome();
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const zone = resolveTapZone((e.clientX - rect.left) / rect.width);
      if (zone === "prev") onPrev();
      else if (zone === "next") onNext();
      else toggleChrome();
    },
    [isScroll, onPrev, onNext, toggleChrome],
  );

  const onSeekRail = useCallback(
    (pct: number) => {
      if (!numPages) return;
      goToPage(Math.max(1, Math.round((pct / 100) * numPages)));
    },
    [numPages, goToPage],
  );

  usePageNavKeys({ onPrev, onNext });

  useEffect(() => {
    if (!isScroll || !numPages) return;
    const root = containerRef.current;
    if (!root) return;
    visibleTopsRef.current.clear();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const page = Number((entry.target as HTMLElement).dataset.page);
          if (!page) continue;
          if (entry.isIntersecting) {
            visibleTopsRef.current.set(page, entry.boundingClientRect.top);
          } else {
            visibleTopsRef.current.delete(page);
          }
        }
        if (suppressObserverRef.current) return;
        const rootTop = root.getBoundingClientRect().top;
        let best: number | null = null;
        let bestDist = Infinity;
        for (const [page, top] of visibleTopsRef.current) {
          const dist = Math.abs(top - rootTop);
          if (dist < bestDist) {
            bestDist = dist;
            best = page;
          }
        }
        if (best !== null && best !== useReaderStore.getState().currentLocation) {
          setCurrentLocation(best);
        }
      },
      { root, threshold: [0, 0.25, 0.5, 1] },
    );
    slotRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [isScroll, numPages, pdfDoc, setCurrentLocation]);

  useEffect(() => {
    if (!isScroll || !numPages) return;
    suppressObserverRef.current = true;
    const raf = requestAnimationFrame(() => {
      const saved = useReaderStore.getState().currentLocation;
      const el = slotRefs.current.get(typeof saved === "number" ? saved : 1);
      el?.scrollIntoView({ block: "start" });
    });
    let release: number | undefined;
    if (pageAspect !== null) {
      release = window.setTimeout(() => {
        suppressObserverRef.current = false;
      }, 400);
    }
    return () => {
      cancelAnimationFrame(raf);
      if (release !== undefined) window.clearTimeout(release);
    };
  }, [isScroll, numPages, pdfDoc, pageAspect]);

  const onZoomIn = useCallback(
    () => setZoom(Math.min(MAX_ZOOM, Math.round((zoom + ZOOM_STEP) * 100) / 100)),
    [zoom, setZoom],
  );
  const onZoomOut = useCallback(
    () => setZoom(Math.max(MIN_ZOOM, Math.round((zoom - ZOOM_STEP) * 100) / 100)),
    [zoom, setZoom],
  );
  const onFitWidth = useCallback(() => setZoom(1), [setZoom]);

  const onToggleInvert = useCallback(() => setTheme(inverted ? "light" : "dark"), [inverted, setTheme]);
  const view = { zoom, onZoomIn, onZoomOut, inverted, onToggleInvert };

  const onNavigateToc = useCallback(
    (entry: TocEntry) => {
      if (typeof entry.target === "number") goToPage(entry.target);
      setTocOpen(false);
    },
    [goToPage],
  );

  const searchProvider = useMemo(() => (pdfDoc ? createPdfSearchProvider(pdfDoc) : null), [pdfDoc]);
  const onJumpToMatch = useCallback(
    (match: SearchMatch, query: string) => {
      if (typeof match.target === "number") {
        goToPage(match.target);
        setHighlightQuery(query);
      }
    },
    [goToPage],
  );

  const customTextRenderer = useMemo(() => {
    if (!highlightQuery) return undefined;
    const needle = highlightQuery.toLowerCase();
    const escapeHtml = (s: string) =>
      s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    return ({ str }: { str: string }) => {
      const haystack = str.toLowerCase();
      let idx = haystack.indexOf(needle);
      if (idx === -1) return escapeHtml(str);
      let html = "";
      let from = 0;
      while (idx !== -1) {
        html += escapeHtml(str.slice(from, idx));
        html += `<mark>${escapeHtml(str.slice(idx, idx + needle.length))}</mark>`;
        from = idx + needle.length;
        idx = haystack.indexOf(needle, from);
      }
      return html + escapeHtml(str.slice(from));
    };
  }, [highlightQuery]);

  const pageWidth = useMemo(() => {
    if (containerWidth === null) return undefined;
    const base = Math.min(containerWidth - 32, 1000);
    return Math.max(base, 200) * (isScroll ? 1 : zoom);
  }, [containerWidth, zoom, isScroll]);

  const estPageHeight = useMemo(() => {
    if (pageWidth && pageAspect) return pageWidth * pageAspect;
    return PDF_EST_PAGE_HEIGHT;
  }, [pageWidth, pageAspect]);

  return (
    <div className="fixed inset-x-0 top-0 bottom-[var(--dock-height,0px)] flex bg-reader-bg">
      <div className="relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] overflow-hidden">
        <ReaderHeader title={bookTitle} detail={currentChapter} visible={chromeVisible} />

        <div
          className="relative min-h-0 min-w-0 overflow-hidden"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onClick={onContentClick}
        >
          <div className="relative mx-auto h-full w-full max-w-measure px-2 py-5">
            <div
              ref={containerRef}
              className={`h-full overflow-y-auto ${isScroll ? "overflow-x-hidden" : "overflow-x-auto"}`}
              style={inverted ? { filter: "invert(1) hue-rotate(180deg)" } : undefined}
            >
              <Document
                file={file}
                onLoadSuccess={onLoadSuccess}
                options={DOCUMENT_OPTIONS}
                loading={<LoadingState />}
                error={<ErrorState />}
                className="min-h-full"
              >
                {isScroll && numPages !== null ? (
                  <div className="flex min-h-full flex-col items-center gap-4 py-2">
                    {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => {
                      const active =
                        n >= currentPage - PDF_SCROLL_WINDOW_BEFORE && n <= currentPage + PDF_SCROLL_WINDOW_AFTER;
                      return (
                        <div
                          key={n}
                          data-page={n}
                          ref={registerSlot(n)}
                          className="w-full max-w-full"
                          style={{
                            width: pageWidth,
                            minHeight: active ? undefined : estPageHeight,
                          }}
                        >
                          {active ? (
                            <Page
                              pageNumber={n}
                              width={pageWidth}
                              renderTextLayer
                              renderAnnotationLayer
                              customTextRenderer={customTextRenderer}
                              className="shadow-lg"
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    key={currentPage}
                    className={`flex min-h-full justify-center ${
                      navDir === "fwd"
                        ? "motion-safe:animate-[page-slide-fwd_0.18s_ease-out]"
                        : "motion-safe:animate-[page-slide-back_0.18s_ease-out]"
                    }`}
                  >
                    <Page
                      pageNumber={currentPage}
                      width={pageWidth}
                      renderTextLayer
                      renderAnnotationLayer
                      customTextRenderer={customTextRenderer}
                      className="shadow-lg"
                    />
                  </div>
                )}
              </Document>
            </div>
          </div>

          {!isScroll && (
            <PageNav
              onPrev={onPrev}
              onNext={onNext}
              canPrev={currentPage > 1}
              canNext={numPages !== null && currentPage < numPages}
              chromeVisible={chromeVisible}
            />
          )}
        </div>

        {numPages !== null && numPages > 0 && (
          <ProgressRail
            percent={(currentPage / numPages) * 100}
            totalPages={numPages}
            ticks={railTicks}
            visible={chromeVisible}
            onSeek={onSeekRail}
          />
        )}

        <TocDrawer open={tocOpen} onOpenChange={setTocOpen} entries={tocEntries} onNavigate={onNavigateToc} />

        {searchProvider && (
          <SearchPanel
            open={searchOpen}
            onOpenChange={setSearchOpen}
            provider={searchProvider}
            onJump={onJumpToMatch}
          />
        )}

        <ReaderToolbar
          visible={chromeVisible}
          leftControls={
            <>
              <HomeButton />
              <PdfNavControls
                hasToc={hasToc}
                onOpenToc={() => setTocOpen(true)}
                onOpenSearch={() => setSearchOpen(true)}
              />
            </>
          }
          formatControls={
            <>
              <PdfViewControls
                {...view}
                onFitWidth={onFitWidth}
                settingsTrigger={
                  <SettingsPopover
                    title="Reader settings"
                    trigger={
                      <ToolbarButton label="Reader settings">
                        <SettingsIcon />
                      </ToolbarButton>
                    }
                  >
                    <ThemePicker />
                    <p className="text-xs text-reader-fg/80">
                      PDF is fixed-layout: "Dark" inverts the page colours; font controls are EPUB-only.
                    </p>
                    <PdfPhoneSettings {...view} />
                  </SettingsPopover>
                }
              />
              <span className="hidden sm:block">
                <PageModeToggle />
              </span>
              {book ? <ConvertControl book={book} /> : null}
            </>
          }
          rightControls={
            <PageJumpInput
              current={currentPage}
              total={numPages}
              onJump={goToPage}
              percent={numPages ? Math.round((currentPage / numPages) * 100) : null}
            />
          }
        />
      </div>
    </div>
  );
}

function LoadingState() {
  return <div className="grid place-items-center py-20 text-sm text-reader-fg/80">Loading PDF…</div>;
}

function ErrorState() {
  return <div className="grid place-items-center py-20 text-sm text-red-500">Failed to load PDF.</div>;
}

function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.2.61.75 1.05 1.42 1.09H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"
        stroke="currentColor"
        strokeWidth="1.75"
      />
    </svg>
  );
}
