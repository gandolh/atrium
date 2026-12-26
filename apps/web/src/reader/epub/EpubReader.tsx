import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ReactReader, ReactReaderStyle, type IReactReaderStyle } from "react-reader";
import { EpubCFI, type Book, type NavItem, type Rendition } from "epubjs";

import type { LibraryBook } from "@ebook-reader/shared";
import { openingLocation, useReaderStore, type ReaderLocation } from "../../store/reader-store";
import {
  ConvertControl,
  HomeButton,
  PageNav,
  pageTurnFor,
  PageJumpInput,
  PageModeToggle,
  PhoneSettings,
  ProgressIndicator,
  ProgressRail,
  ReaderHeader,
  ReaderToolbar,
  resolveSwipe,
  resolveTapZone,
  SearchPanel,
  SettingsPopover,
  ToolbarButton,
  TocSidebar,
  type RailTick,
  type SearchMatch,
  type TocEntry,
  resolveTheme,
  useApplyTheme,
  useAutoHideChrome,
  useChromeToggle,
  usePageNavKeys,
} from "../chrome";
import { EpubNavControls, EpubViewControls } from "./EpubControls";
import { EpubSettings, fontStackFor } from "./EpubSettings";
import { useEpubToc } from "./use-epub-toc";
import { cssToken } from "../../lib/tokens";
import { canCloseWhileStarting } from "./epub-closing";
import { placeNow, showAgain } from "./epub-place";
import { useEpubTheme, themeRules } from "./use-epub-theme";
import { createEpubSearchProvider } from "./epub-search";
import { resolveSpineHref } from "./resolve-spine-href";
import {
  buildPageMapDetached,
  settledStageSize,
  bookPageFromLocation,
  type EpubPageMap,
  type LocationLike,
} from "./epub-page-map";

const MAX_CACHE_ENTRIES = 6;
const pageMapCache = new Map<string, EpubPageMap>();
const locationsCache = new Map<string, string>();

function cacheSet<V>(cache: Map<string, V>, key: string, value: V) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function bookIdentity(file: File): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

function pageMapKey(
  file: File,
  fontSettings: { size: number; family: string; lineSpacing: number; margins: number },
  size: { width: number; height: number },
): string {
  return [
    bookIdentity(file),
    fontSettings.size,
    fontSettings.family,
    fontSettings.lineSpacing,
    fontSettings.margins,
    size.width.toFixed(1),
    size.height.toFixed(1),
  ].join("|");
}

function hrefMatches(target: unknown, href: string): boolean {
  if (typeof target !== "string") return false;
  const [t = ""] = target.split("#");
  const [h = ""] = href.split("#");
  return t === h || h.endsWith(`/${t}`) || t.endsWith(`/${h}`);
}

const fileKeys = new WeakMap<File, number>();
let lastFileKey = 0;

function keyFor(file: File): number {
  let key = fileKeys.get(file);
  if (key === undefined) {
    lastFileKey += 1;
    key = lastFileKey;
    fileKeys.set(file, key);
  }
  return key;
}

export function EpubReader({ file, book }: { file: File; book?: LibraryBook | null }) {
  return <EpubReaderView key={keyFor(file)} file={file} book={book} />;
}

function EpubReaderView({ file, book }: { file: File; book?: LibraryBook | null }) {
  const setCurrentLocation = useReaderStore((s) => s.setCurrentLocation);
  const chromeVisible = useReaderStore((s) => s.chromeVisible);
  const tocSidebarOpen = useReaderStore((s) => s.tocSidebarOpen);
  const toggleTocSidebar = useReaderStore((s) => s.toggleTocSidebar);
  const fontSettings = useReaderStore((s) => s.fontSettings);
  const pageMode = useReaderStore((s) => s.pageMode);

  const [data, setData] = useState<ArrayBuffer | null>(null);
  const [rendition, setRendition] = useState<Rendition | null>(null);
  const bookRef = useRef<Book | null>(null);
  const latestRenditionRef = useRef<Rendition | null>(null);
  const [toc, setToc] = useState<NavItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [pageMap, setPageMap] = useState<EpubPageMap | null>(null);
  const pageMapRef = useRef<EpubPageMap | null>(null);
  const [bookPage, setBookPage] = useState<number | null>(null);
  const [recomputeToken, setRecomputeToken] = useState(0);
  const settingsSettledRef = useRef(false);
  const [bookTitle, setBookTitle] = useState<string | null>(null);
  const [currentTocId, setCurrentTocId] = useState<string | null>(null);
  const [chapterLabel, setChapterLabel] = useState<string | null>(null);
  const [locationsReady, setLocationsReady] = useState(false);
  const jumpSteppingRef = useRef(false);
  const openingCfiRef = useRef<string | null>(null);
  const [jumping, setJumping] = useState(false);

  useApplyTheme();
  const revealChrome = useAutoHideChrome();
  const whenPlaceHolds = useEpubTheme(rendition);

  const refreshProgress = useCallback((r: Rendition) => {
    try {
      const current = r.currentLocation() as unknown as {
        start?: { percentage?: number };
      };
      const p = current?.start?.percentage;
      if (typeof p === "number" && p >= 0) {
        setPercent(Math.round(p * 100));
        useReaderStore.getState().setProgressFraction(Math.min(Math.max(p, 0), 1));
      }
    } catch {
      /* progress readout is best-effort */
    }
  }, []);

  useEffect(() => {
    if (!rendition || !data || pageMode === "scroll") return;
    let cancelled = false;

    const { theme: picked, fontSettings } = useReaderStore.getState();
    const theme = resolveTheme(picked);
    const applyStyles = (r: Rendition) => {
      const name = `reader-${theme}`;
      r.themes.register(name, themeRules(theme, fontSettings.lineSpacing, fontSettings.margins));
      r.themes.select(name);
      r.themes.fontSize(`${fontSettings.size}px`);
      r.themes.font(fontStackFor(fontSettings.family));
    };

    const applyMap = (map: EpubPageMap) => {
      pageMapRef.current = map;
      setPageMap(map);
      const loc = rendition.currentLocation() as unknown as LocationLike;
      setBookPage(bookPageFromLocation(loc, map));
      refreshProgress(rendition);
    };

    void (async () => {
      const size = await settledStageSize(rendition);
      if (cancelled) return;
      const key = pageMapKey(file, fontSettings, size);
      const cached = pageMapCache.get(key);
      if (cached) {
        cacheSet(pageMapCache, key, cached);
        applyMap(cached);
        return;
      }
      let bytes: ArrayBuffer;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        return;
      }
      if (cancelled) return;
      try {
        const map = await buildPageMapDetached(bytes, size, applyStyles);
        if (cancelled) return;
        cacheSet(pageMapCache, key, map);
        applyMap(map);
      } catch {
        /* the page numbers stay off; a resize or a settings change tries again */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rendition, data, recomputeToken, pageMode, file, refreshProgress]);

  useEffect(() => {
    if (!settingsSettledRef.current) {
      settingsSettledRef.current = true;
      return;
    }
    const id = setTimeout(() => setRecomputeToken((t) => t + 1), 500);
    return () => clearTimeout(id);
  }, [fontSettings.size, fontSettings.family, fontSettings.lineSpacing, fontSettings.margins]);

  const pageMapActive = rendition !== null && data !== null && pageMode !== "scroll";
  useEffect(() => {
    if (!pageMapActive) return;
    let id: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(id);
      id = setTimeout(() => setRecomputeToken((t) => t + 1), 600);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(id);
      window.removeEventListener("resize", onResize);
    };
  }, [pageMapActive]);

  useEffect(() => {
    let cancelled = false;
    settingsSettledRef.current = false;
    const saved = openingLocation(useReaderStore.getState());
    setCurrentLocation(typeof saved === "string" ? saved : null);
    void (async () => {
      const buf = await file.arrayBuffer();
      if (!cancelled) setData(buf);
    })();
    return () => {
      cancelled = true;
    };
  }, [file, setCurrentLocation]);

  const onGetRendition = useCallback(
    (r: Rendition, opensAt: ReaderLocation) => {
      canCloseWhileStarting(r);
      openingCfiRef.current = typeof opensAt === "string" ? opensAt : null;
      setRendition(r);
      bookRef.current = r.book;
      latestRenditionRef.current = r;
      r.book.loaded.metadata
        .then((m) => setBookTitle(m?.title?.trim() || null))
        .catch(() => {
          /* header falls back to nothing */
        });
      const locKey = bookIdentity(file);
      const isCurrent = () => latestRenditionRef.current === r;
      r.book.ready
        .then(() => {
          if (!isCurrent()) return;
          const saved = locationsCache.get(locKey);
          if (saved) {
            const locations = r.book.locations as unknown as {
              load(json: string): void;
            };
            locations.load(saved);
            cacheSet(locationsCache, locKey, saved);
            return;
          }
          return r.book.locations.generate(1000).then(() => {
            if (!isCurrent()) return;
            try {
              const save = (r.book.locations as unknown as { save(): string }).save();
              cacheSet(locationsCache, locKey, save);
            } catch {
              /* caching is best-effort */
            }
          });
        })
        .then(() => {
          if (!isCurrent()) return;
          setLocationsReady(true);
          refreshProgress(r);
        })
        .catch(() => {
          /* rail falls back to spine percentage */
        });
    },
    [refreshProgress, file],
  );

  useEffect(() => {
    if (!rendition) return;
    const onRelocated = (loc: LocationLike) => {
      const place = jumpSteppingRef.current ? null : placeNow(rendition);
      if (place) setCurrentLocation(place);
      refreshProgress(rendition);
      const map = pageMapRef.current;
      if (map) setBookPage(bookPageFromLocation(loc, map));
    };
    rendition.on("relocated", onRelocated);
    return () => rendition.off("relocated", onRelocated);
  }, [rendition, setCurrentLocation, refreshProgress]);

  const onTocChanged = useCallback((next: NavItem[]) => setToc(next), []);

  const tocEntries = useEpubToc(toc);
  const hasToc = tocEntries.length > 0;

  useEffect(() => {
    if (!rendition || tocEntries.length === 0) return;
    const onRelocated = (loc: { start?: { href?: string } }) => {
      const href = loc?.start?.href;
      if (!href) return;
      const found = tocEntries.find((e) => hrefMatches(e.target, href)) ?? null;
      setCurrentTocId(found?.id ?? null);
      setChapterLabel(found?.label ?? null);
    };
    rendition.on("relocated", onRelocated);
    return () => rendition.off("relocated", onRelocated);
  }, [rendition, tocEntries]);

  const railTicks = useMemo((): RailTick[] => {
    if (!rendition || !locationsReady || tocEntries.length === 0) return [];
    const book = rendition.book;
    try {
      const locations = book.locations as unknown as {
        length(): number;
        cfiFromLocation(loc: number): string;
      };
      const total = locations.length();
      if (!total) return [];

      const firstLocBySpine = new Map<number, number>();
      for (let i = 0; i < total; i++) {
        const parsed = new EpubCFI(locations.cfiFromLocation(i)) as unknown as {
          spinePos: number;
        };
        if (!firstLocBySpine.has(parsed.spinePos)) {
          firstLocBySpine.set(parsed.spinePos, i);
        }
      }

      const spine = book.spine as unknown as {
        get(target: string): { index?: number } | null;
      };
      const seen = new Set<number>();
      const ticks: RailTick[] = [];
      for (const entry of tocEntries) {
        if (entry.depth !== 0 || typeof entry.target !== "string") continue;
        const resolved = resolveSpineHref(book, entry.target);
        if (!resolved) continue;
        const index = spine.get(resolved)?.index;
        if (index == null || seen.has(index)) continue;
        seen.add(index);
        const loc = firstLocBySpine.get(index);
        if (loc == null) continue;
        ticks.push({ pct: (loc / total) * 100, label: entry.label });
      }
      return ticks;
    } catch {
      return [];
    }
  }, [rendition, locationsReady, tocEntries]);

  const jumpTo = useCallback(
    (target: string, after?: () => void) => {
      if (!rendition) return;
      whenPlaceHolds(() => {
        setJumping(true);
        void rendition
          .display(target)
          .then(() => after?.())
          .catch(() => {
            /* jump is best-effort */
          })
          .finally(() => {
            requestAnimationFrame(() => setJumping(false));
          });
      });
    },
    [rendition, whenPlaceHolds],
  );

  useEffect(() => {
    const opening = openingCfiRef.current;
    if (!rendition || !opening) return;
    let stale = false;
    let relocations = 0;
    const moved = () => stale || relocations > 1;
    const onRelocated = () => {
      relocations += 1;
      if (relocations !== 1) return;
      void showAgain(rendition, moved, () => {
        rendition.off("relocated", onRelocated);
        jumpTo(opening);
      });
    };
    rendition.on("relocated", onRelocated);
    return () => {
      stale = true;
      rendition.off("relocated", onRelocated);
    };
  }, [rendition, jumpTo]);

  const onNavigateToc = useCallback(
    (entry: TocEntry) => {
      if (typeof entry.target === "string" && rendition) {
        const resolved = resolveSpineHref(rendition.book, entry.target);
        if (resolved) jumpTo(resolved);
      }
    },
    [rendition, jumpTo],
  );

  const onPrev = useCallback(() => {
    whenPlaceHolds(() => void rendition?.prev());
  }, [rendition, whenPlaceHolds]);
  const onNext = useCallback(() => {
    whenPlaceHolds(() => void rendition?.next());
  }, [rendition, whenPlaceHolds]);

  usePageNavKeys({ onPrev, onNext });

  // epub.js listens to a text's keys passively, so only a listener of our own can stop the browser's own scroll.
  useEffect(() => {
    if (!rendition) return;
    const onKey = (event: KeyboardEvent) => {
      const turn = pageTurnFor(event);
      if (!turn) return;
      event.preventDefault();
      if (turn === "prev") onPrev();
      else onNext();
    };
    const texts = () => rendition.getContents() as unknown as { document?: Document }[];
    const listen = (contents: { document?: Document }) => contents.document?.addEventListener("keydown", onKey);
    rendition.hooks.content.register(listen);
    texts().forEach(listen);
    return () => {
      rendition.hooks.content.deregister(listen);
      texts().forEach((contents) => contents.document?.removeEventListener("keydown", onKey));
    };
  }, [rendition, onPrev, onNext]);

  useEffect(() => {
    if (!rendition) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    rendition.on("keydown", revealChrome);
    if (!coarse) rendition.on("click", revealChrome);
    return () => {
      rendition.off("keydown", revealChrome);
      if (!coarse) rendition.off("click", revealChrome);
    };
  }, [rendition, revealChrome]);

  const toggleChrome = useChromeToggle();
  useEffect(() => {
    if (!rendition) return;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const onTap = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("a")) return;
      const view = e.view;
      if (view?.getSelection?.()?.toString()) return;
      if (pageMode === "scroll") {
        toggleChrome();
        return;
      }
      const frameRect = view?.frameElement?.getBoundingClientRect();
      const width = window.innerWidth;
      const zone = frameRect && width > 0 ? resolveTapZone((frameRect.left + e.clientX) / width) : "toggle";
      if (zone === "prev") onPrev();
      else if (zone === "next") onNext();
      else toggleChrome();
    };
    rendition.on("click", onTap);
    return () => rendition.off("click", onTap);
  }, [rendition, pageMode, onPrev, onNext, toggleChrome]);

  useEffect(() => {
    if (!rendition || pageMode === "scroll") return;
    let startX = 0;
    let startY = 0;
    let startedAt = 0;
    const onTouchStart = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!t) return;
      startX = t.screenX;
      startY = t.screenY;
      startedAt = performance.now();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!t || !startedAt) return;
      const action = resolveSwipe(t.screenX - startX, t.screenY - startY, performance.now() - startedAt);
      startedAt = 0;
      if (action === "next") onNext();
      else if (action === "prev") onPrev();
    };
    rendition.on("touchstart", onTouchStart);
    rendition.on("touchend", onTouchEnd);
    return () => {
      rendition.off("touchstart", onTouchStart);
      rendition.off("touchend", onTouchEnd);
    };
  }, [rendition, pageMode, onPrev, onNext]);

  const searchProvider = useMemo(() => {
    if (!rendition) return null;
    return createEpubSearchProvider(rendition.book);
  }, [rendition]);

  const searchHighlightRef = useRef<string | null>(null);

  const onJumpToMatch = useCallback(
    (match: SearchMatch) => {
      if (typeof match.target === "string" && rendition) {
        const cfiTarget = match.target;
        if (searchHighlightRef.current) {
          try {
            rendition.annotations.remove(searchHighlightRef.current, "highlight");
          } catch {
            /* stale/never-rendered highlight — nothing to remove */
          }
          searchHighlightRef.current = null;
        }
        jumpTo(cfiTarget, () => {
          try {
            rendition.annotations.highlight(cfiTarget, {}, undefined, "search-highlight", {
              fill: cssToken("--highlight-search"),
              "fill-opacity": "0.4",
              "mix-blend-mode": "multiply",
            });
            searchHighlightRef.current = cfiTarget;
          } catch {
            /* highlight is best-effort; the jump already landed */
          }
        });
      }
    },
    [rendition, jumpTo],
  );

  const onSeek = useCallback(
    (pct: number) => {
      const book = bookRef.current;
      if (!book || !rendition) return;
      try {
        const locations = book.locations as unknown as {
          cfiFromPercentage(p: number): string;
        };
        const target = locations.cfiFromPercentage(pct / 100);
        if (target) jumpTo(target);
      } catch {
        /* seek is best-effort */
      }
    },
    [rendition, jumpTo],
  );

  const jumpToBookPage = useCallback(
    (page: number) => {
      const map = pageMapRef.current;
      const book = bookRef.current;
      if (!map || !book || !rendition || jumpSteppingRef.current) return;
      const target = Math.min(Math.max(page, 1), map.total);

      let idx = 0;
      for (let i = 0; i < map.offsets.length; i++) {
        const start = map.offsets[i];
        if (start === undefined) continue;
        const count = map.counts[i] ?? 0;
        if (count > 0 && target > start && target <= start + count) {
          idx = i;
          break;
        }
      }
      const pageInChapter = target - (map.offsets[idx] ?? 0);

      const spine = book.spine as unknown as {
        get(target: number): { href?: string } | null;
      };
      const href = spine.get(idx)?.href;
      if (!href) return;

      setJumping(true);
      jumpSteppingRef.current = true;
      void (async () => {
        try {
          await rendition.display(href);
          for (let k = 1; k < pageInChapter; k++) {
            await rendition.next();
          }
        } catch {
          /* jump is best-effort */
        } finally {
          jumpSteppingRef.current = false;
          try {
            const settled = rendition.currentLocation() as unknown as LocationLike & {
              start?: { cfi?: string };
            };
            const cfi = settled?.start?.cfi;
            if (cfi) setCurrentLocation(cfi);
            const m = pageMapRef.current;
            if (m) setBookPage(bookPageFromLocation(settled, m));
            refreshProgress(rendition);
          } catch {
            /* settle read is best-effort */
          }
          requestAnimationFrame(() => setJumping(false));
        }
      })();
    },
    [rendition, setCurrentLocation, refreshProgress],
  );

  const isScroll = pageMode === "scroll";

  if (!data) {
    return <SkeletonPage />;
  }

  return (
    <div className="fixed inset-x-0 top-0 bottom-[var(--dock-height,0px)] flex bg-reader-bg">
      <TocSidebar
        open={tocSidebarOpen}
        entries={tocEntries}
        onNavigate={onNavigateToc}
        onClose={toggleTocSidebar}
        currentId={currentTocId}
      />

      <div className="relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] overflow-hidden">
        <ReaderHeader title={bookTitle} detail={chapterLabel} visible={chromeVisible} />

        <div className="relative min-h-0 min-w-0 overflow-hidden">
          <div
            className="relative mx-auto h-full w-full max-w-measure px-2 py-5"
            data-reader-flow={isScroll ? "scroll" : "paged"}
          >
            <EpubText
              key={pageMode}
              data={data}
              isScroll={isScroll}
              onRendition={onGetRendition}
              onTocChanged={onTocChanged}
            />
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 bg-reader-bg transition-opacity duration-150 motion-reduce:transition-none ${
                jumping ? "opacity-100" : "opacity-0"
              }`}
            />
          </div>
          {!isScroll && <PageNav onPrev={onPrev} onNext={onNext} canPrev canNext chromeVisible={chromeVisible} />}
        </div>

        <ProgressRail
          percent={percent ?? 0}
          totalPages={pageMap?.total ?? null}
          ticks={railTicks}
          visible={chromeVisible}
          onSeek={onSeek}
        />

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
              <EpubNavControls
                hasToc={hasToc}
                onOpenToc={toggleTocSidebar}
                tocActive={tocSidebarOpen}
                onOpenSearch={() => setSearchOpen(true)}
              />
            </>
          }
          formatControls={
            <>
              <EpubViewControls
                settingsTrigger={
                  <SettingsPopover
                    title="Reader settings"
                    trigger={
                      <ToolbarButton label="Reader settings">
                        <span className="text-sm leading-none font-semibold tracking-tight">Aa</span>
                      </ToolbarButton>
                    }
                  >
                    <EpubSettings />
                    <PhoneSettings>
                      <PageModeToggle isRow />
                    </PhoneSettings>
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
            <div className="flex min-w-0 items-center gap-2">
              {chapterLabel && (
                <span className="hidden max-w-[9rem] min-w-0 truncate text-xs text-reader-fg/80 md:inline">
                  {chapterLabel}
                </span>
              )}
              {isScroll ? (
                <ProgressIndicator current={percent ?? 0} total={100} variant="percent" />
              ) : (
                <PageJumpInput
                  current={bookPage}
                  total={pageMap?.total ?? null}
                  onJump={(target) => whenPlaceHolds(() => jumpToBookPage(target))}
                  percent={percent}
                />
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}

const READER_STYLES: IReactReaderStyle = {
  ...ReactReaderStyle,
  arrow: { ...ReactReaderStyle.arrow, display: "none" },
  prev: { ...ReactReaderStyle.prev, display: "none" },
  next: { ...ReactReaderStyle.next, display: "none" },
  tocButton: { ...ReactReaderStyle.tocButton, display: "none" },
  tocArea: { ...ReactReaderStyle.tocArea, display: "none" },
  tocBackground: { ...ReactReaderStyle.tocBackground, display: "none" },
  container: { ...ReactReaderStyle.container, background: "transparent" },
  readerArea: { ...ReactReaderStyle.readerArea, background: "transparent", boxShadow: "none", transition: "none" },
  reader: { ...ReactReaderStyle.reader, top: 0, left: 0, right: 0, bottom: 0 },
};

/** The book's text in one view, opened at the place the reader is at. That place isn't passed on again while the view
 * lives: react-reader shows every place it is given, which would move the text under the reader. */
function EpubText({
  data,
  isScroll,
  onRendition,
  onTocChanged,
}: {
  data: ArrayBuffer;
  isScroll: boolean;
  onRendition: (rendition: Rendition, opensAt: ReaderLocation) => void;
  onTocChanged: (toc: NavItem[]) => void;
}) {
  const [opensAt] = useState(() => useReaderStore.getState().currentLocation);
  return (
    <ReactReader
      url={data}
      location={opensAt ?? 0}
      locationChanged={() => {}}
      getRendition={(rendition) => onRendition(rendition, opensAt)}
      tocChanged={onTocChanged}
      showToc={false}
      swipeable={false}
      handleKeyPress={() => {}}
      readerStyles={READER_STYLES}
      loadingView={<SkeletonPage />}
      epubOptions={{
        flow: isScroll ? "scrolled" : "paginated",
        manager: isScroll ? "continuous" : "default",
        spread: "none",
      }}
    />
  );
}

function SkeletonPage() {
  const widths = [
    "w-2/5",
    "w-full",
    "w-full",
    "w-11/12",
    "w-full",
    "w-4/5",
    "",
    "w-full",
    "w-full",
    "w-10/12",
    "w-full",
    "w-3/5",
  ];
  return (
    <div
      role="status"
      aria-label="Loading book"
      className="mx-auto flex h-full w-full max-w-measure flex-col gap-3.5 px-10 pt-20"
    >
      {widths.map((w, i) =>
        w === "" ? (
          <div key={i} className="h-3" />
        ) : (
          <div key={i} className={`h-3.5 rounded-sm bg-reader-fg/10 motion-safe:animate-pulse ${w}`} />
        ),
      )}
    </div>
  );
}
