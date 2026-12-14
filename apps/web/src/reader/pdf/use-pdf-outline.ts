import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";

import type { TocEntry } from "../chrome";

const NO_ENTRIES: TocEntry[] = [];

export function usePdfOutline(doc: PDFDocumentProxy | null): TocEntry[] {
  const [loaded, setLoaded] = useState<{ doc: PDFDocumentProxy; entries: TocEntry[] } | null>(null);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    const setEntries = (entries: TocEntry[]) => {
      if (!cancelled) setLoaded({ doc, entries });
    };

    void (async () => {
      const outline = await doc.getOutline();
      if (!outline || outline.length === 0) {
        setEntries([]);
        return;
      }

      const flat: TocEntry[] = [];
      let counter = 0;

      const resolvePage = async (dest: string | unknown[] | null): Promise<number | null> => {
        try {
          const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
          if (!Array.isArray(explicit) || explicit.length === 0) return null;
          const ref = explicit[0];
          const pageIndex = await doc.getPageIndex(ref as Parameters<typeof doc.getPageIndex>[0]);
          return pageIndex + 1;
        } catch {
          return null;
        }
      };

      type OutlineNode = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

      const walk = async (nodes: OutlineNode[], depth: number) => {
        for (const node of nodes) {
          const page = await resolvePage(node.dest);
          flat.push({
            id: `toc-${counter++}`,
            label: node.title,
            depth,
            target: page,
          });
          if (node.items && node.items.length > 0) {
            await walk(node.items as OutlineNode[], depth + 1);
          }
        }
      };

      await walk(outline, 0);
      setEntries(flat);
    })();

    return () => {
      cancelled = true;
    };
  }, [doc]);

  return loaded !== null && loaded.doc === doc ? loaded.entries : NO_ENTRIES;
}
