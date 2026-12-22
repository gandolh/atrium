import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { NoteNib, NotePage, PageOrientation, PageTemplate } from "@ebook-reader/shared";

import { cssToken } from "./lib/tokens";
import { fitsLandscape } from "./page-geometry";
import { textBoxLines } from "./render";
import { BLANK_PAGE, INKS, type NoteKitTool } from "./tools";

const HISTORY_LIMIT = 50;

export interface NoteKitOptions {
  pages: NotePage[];
  onPagesChange: Dispatch<SetStateAction<NotePage[]>>;
  writingAssist?: boolean;
  onWritingAssistChange?: (on: boolean) => void;
}

export interface NoteKit {
  page: NotePage;
  pageIndex: number;
  pageCount: number;
  tool: NoteKitTool;
  setTool: (tool: NoteKitTool) => void;
  nib: NoteNib;
  setNib: (nib: NoteNib) => void;
  color: string;
  setColor: (color: string) => void;
  thicknessIndex: number;
  setThicknessIndex: (index: number) => void;
  setPageTemplate: (template: PageTemplate) => void;
  setPageOrientation: (orientation: PageOrientation) => void;
  canTurnLandscape: boolean;
  prevPage: () => void;
  nextPage: () => void;
  addPage: () => void;
  beginChange: () => void;
  mutatePage: (fn: (page: NotePage) => NotePage) => void;
  replacePages: (pages: NotePage[]) => void;
  loadPages: (pages: NotePage[]) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  writingAssist: boolean;
  setWritingAssist: (on: boolean) => void;
  assistStatus: string | null;
  setAssistStatus: Dispatch<SetStateAction<string | null>>;
}

export function useNoteKit({
  pages,
  onPagesChange,
  writingAssist: hostWritingAssist,
  onWritingAssistChange,
}: NoteKitOptions): NoteKit {
  const [pageIndex, setPageIndex] = useState(0);

  const [tool, setTool] = useState<NoteKitTool>("pen");
  const [nib, setNib] = useState<NoteNib>("pen");
  const [color, setColor] = useState<string>(() => cssToken(INKS[0].token));
  const [thicknessIndex, setThicknessIndex] = useState(1);
  const [ownWritingAssist, setOwnWritingAssist] = useState(false);
  const writingAssist = hostWritingAssist ?? ownWritingAssist;
  const [assistStatus, setAssistStatus] = useState<string | null>(null);
  const setWritingAssist = useCallback(
    (on: boolean) => {
      setOwnWritingAssist(on);
      setAssistStatus(null);
      onWritingAssistChange?.(on);
    },
    [onWritingAssistChange],
  );

  const undoRef = useRef<NotePage[][]>([]);
  const redoRef = useRef<NotePage[][]>([]);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const syncHistory = useCallback(() => {
    setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });
  }, []);

  const page = pages[pageIndex] ?? BLANK_PAGE;

  const beginChange = useCallback(() => {
    undoRef.current.push(structuredClone(pages));
    if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
    redoRef.current = [];
    syncHistory();
  }, [pages, syncHistory]);

  const mutatePage = useCallback(
    (fn: (p: NotePage) => NotePage) => {
      onPagesChange((prev) => prev.map((p, i) => (i === pageIndex ? fn(p) : p)));
    },
    [onPagesChange, pageIndex],
  );

  const setPageTemplate = useCallback(
    (t: PageTemplate) => {
      if ((pages[pageIndex]?.template ?? "blank") === t) return;
      beginChange();
      mutatePage((p) => ({ ...p, template: t }));
    },
    [pages, pageIndex, beginChange, mutatePage],
  );

  const canTurnLandscape = useMemo(() => fitsLandscape(page, textBoxLines), [page]);

  const setPageOrientation = useCallback(
    (o: PageOrientation) => {
      const current = pages[pageIndex];
      if (!current || current.orientation === o) return;
      if (o === "landscape" && !fitsLandscape(current, textBoxLines)) return;
      beginChange();
      mutatePage((p) => ({ ...p, orientation: o }));
    },
    [pages, pageIndex, beginChange, mutatePage],
  );

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(structuredClone(pages));
    onPagesChange(prev);
    setPageIndex((i) => Math.min(i, prev.length - 1));
    syncHistory();
  }, [pages, onPagesChange, syncHistory]);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(structuredClone(pages));
    onPagesChange(next);
    syncHistory();
  }, [pages, onPagesChange, syncHistory]);

  const replacePages = useCallback(
    (next: NotePage[]) => {
      beginChange();
      onPagesChange(next);
      setPageIndex((i) => Math.min(i, next.length - 1));
    },
    [beginChange, onPagesChange],
  );

  const loadPages = useCallback(
    (next: NotePage[]) => {
      undoRef.current = [];
      redoRef.current = [];
      syncHistory();
      onPagesChange(next);
      setPageIndex((i) => Math.min(i, next.length - 1));
    },
    [onPagesChange, syncHistory],
  );

  const prevPage = useCallback(() => setPageIndex((i) => Math.max(0, i - 1)), []);
  const nextPage = useCallback(() => setPageIndex((i) => Math.min(pages.length - 1, i + 1)), [pages.length]);
  const addPage = useCallback(() => {
    beginChange();
    const at = Math.min(pageIndex, pages.length - 1) + 1;
    const { template, orientation } = page;
    onPagesChange((prev) => [
      ...prev.slice(0, at),
      { ...structuredClone(BLANK_PAGE), template, orientation },
      ...prev.slice(at),
    ]);
    setPageIndex(at);
  }, [beginChange, onPagesChange, page, pageIndex, pages.length]);

  return {
    page,
    pageIndex,
    pageCount: pages.length,
    tool,
    setTool,
    nib,
    setNib,
    color,
    setColor,
    thicknessIndex,
    setThicknessIndex,
    setPageTemplate,
    setPageOrientation,
    canTurnLandscape,
    prevPage,
    nextPage,
    addPage,
    beginChange,
    mutatePage,
    replacePages,
    loadPages,
    undo,
    redo,
    canUndo: history.undo > 0,
    canRedo: history.redo > 0,
    writingAssist,
    setWritingAssist,
    assistStatus,
    setAssistStatus,
  };
}
