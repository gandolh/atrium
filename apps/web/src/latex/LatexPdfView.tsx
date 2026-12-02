import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Document, Page } from "react-pdf";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

import "../reader/pdf/pdf-worker";

export interface PdfViewStatus {
  page: number;
  numPages: number;
}

const GUTTER = 16;
const MIN_PAGE_WIDTH = 120;
const RENDER_MARGIN = 2;
const A4_ASPECT = 297 / 210;
const MAX_CANVAS_PIXELS = 4096 * 4096;

interface Loaded {
  file: File;
  doc: PDFDocumentProxy;
  numPages: number;
  aspect: number;
  aspects: Readonly<Record<number, number>>;
}

interface Anchor {
  atTop: boolean;
  page: number;
  fraction: number;
  centerX: number;
}

function pageAspect(page: PDFPageProxy): number | null {
  const viewport = page.getViewport({ scale: 1 });
  return viewport.width > 0 ? viewport.height / viewport.width : null;
}

export function LatexPdfView({
  file,
  zoom,
  onStatus,
}: {
  file: File;
  zoom: number;
  onStatus: (status: PdfViewStatus) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<Anchor | null>(null);
  const statusRef = useRef<PdfViewStatus | null>(null);
  const frameRef = useRef(0);
  const fileRef = useRef(file);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [paneWidth, setPaneWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const [range, setRange] = useState<readonly [number, number]>([1, 1]);

  const ready = loaded !== null && loaded.file === file;
  const count = loaded?.numPages ?? 0;
  const pageWidth = Math.floor(Math.max(MIN_PAGE_WIDTH, paneWidth - 2 * GUTTER) * zoom);

  useLayoutEffect(() => {
    fileRef.current = file;
  }, [file]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      setVisible(width > 0);
      if (width > 0) setPaneWidth(width);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const onLoadSuccess = useCallback((doc: PDFDocumentProxy) => {
    const source = fileRef.current;
    void doc
      .getPage(1)
      .then(pageAspect, () => null)
      .then((aspect) => {
        if (fileRef.current !== source) return;
        setLoaded({ file: source, doc, numPages: doc.numPages, aspect: aspect ?? A4_ASPECT, aspects: {} });
      });
  }, []);

  const onPageLoad = useCallback((page: PDFPageProxy) => {
    const aspect = pageAspect(page);
    if (aspect === null) return;
    setLoaded((prev) => {
      if (!prev || prev.numPages < page.pageNumber) return prev;
      const known = prev.aspects[page.pageNumber] ?? prev.aspect;
      if (Math.abs(known - aspect) < 0.001) return prev;
      return { ...prev, aspects: { ...prev.aspects, [page.pageNumber]: aspect } };
    });
  }, []);

  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0 || count === 0) return;
    const box = el.getBoundingClientRect();
    let first = 0;
    let last = 0;
    let best = 0;
    let bestOverlap = -1;
    let anchor: Anchor | null = null;
    for (const slot of el.querySelectorAll<HTMLElement>("[data-page]")) {
      const n = Number(slot.dataset.page);
      const rect = slot.getBoundingClientRect();
      if (rect.bottom <= box.top) continue;
      if (rect.top >= box.bottom) break;
      anchor ??= {
        atTop: el.scrollTop <= 0,
        page: n,
        fraction: rect.height > 0 ? (box.top - rect.top) / rect.height : 0,
        centerX: el.scrollWidth > 0 ? (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth : 0.5,
      };
      if (first === 0) first = n;
      last = n;
      const overlap = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = n;
      }
    }
    if (anchor) anchorRef.current = anchor;
    if (first === 0) return;
    const from = Math.max(1, first - RENDER_MARGIN);
    const to = Math.min(count, last + RENDER_MARGIN);
    setRange((prev) => (prev[0] === from && prev[1] === to ? prev : [from, to]));
    const status = statusRef.current;
    if (!status || status.page !== best || status.numPages !== count) {
      statusRef.current = { page: best, numPages: count };
      onStatus(statusRef.current);
    }
  }, [count, onStatus]);

  const onScroll = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      measure();
    });
  }, [measure]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const anchor = anchorRef.current;
    if (!el || !visible || count === 0) return;
    if (anchor) {
      const beyond = anchor.page > count;
      const slot = el.querySelector<HTMLElement>(`[data-page="${Math.min(anchor.page, count)}"]`);
      if (anchor.atTop) {
        el.scrollTop = 0;
      } else if (slot) {
        const rect = slot.getBoundingClientRect();
        const top = rect.top - el.getBoundingClientRect().top + el.scrollTop;
        el.scrollTop = top + (beyond ? 0 : anchor.fraction * rect.height);
      }
      el.scrollLeft = anchor.centerX * el.scrollWidth - el.clientWidth / 2;
    }
    measure();
  }, [visible, count, pageWidth, loaded, ready, measure]);

  const slots = (withPages: boolean) => (
    <div className="flex w-max min-w-full flex-col gap-4 py-4" style={{ paddingInline: GUTTER }}>
      {Array.from({ length: count }, (_, i) => i + 1).map((n) => {
        const height = Math.floor(pageWidth * (loaded?.aspects[n] ?? loaded?.aspect ?? A4_ASPECT));
        const near = withPages && n >= range[0] && n <= range[1];
        return (
          <div key={n} data-page={n} className="mx-auto shrink-0" style={{ width: pageWidth, height }}>
            {near && (
              <Page
                pageNumber={n}
                width={pageWidth}
                devicePixelRatio={Math.min(
                  window.devicePixelRatio || 1,
                  Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, pageWidth * height)),
                )}
                loading={null}
                onLoadSuccess={onPageLoad}
                className="size-full shadow-lg dark:hue-rotate-180 dark:invert"
              />
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      tabIndex={0}
      role="region"
      aria-label="Compiled PDF"
      className="h-full [scrollbar-gutter:stable] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {paneWidth > 0 && (
        <Document
          file={file}
          onLoadSuccess={onLoadSuccess}
          loading={loaded ? slots(false) : <ViewMessage>Loading the PDF…</ViewMessage>}
          error={<ViewMessage danger>The PDF could not be shown. Compile again to retry.</ViewMessage>}
        >
          {loaded ? slots(ready) : <ViewMessage>Loading the PDF…</ViewMessage>}
        </Document>
      )}
    </div>
  );
}

function ViewMessage({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return (
    <p className={`px-6 py-16 text-center font-ui text-sm ${danger ? "text-danger" : "text-ink-variant"}`}>
      {children}
    </p>
  );
}
