import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

import type { SearchMatch, SearchProvider } from "../chrome";

const EXCERPT_RADIUS = 60;
const MAX_RESULTS = 400;

export function createPdfSearchProvider(doc: PDFDocumentProxy): SearchProvider {
  return {
    async search(query: string): Promise<SearchMatch[]> {
      const needle = query.toLowerCase();
      const results: SearchMatch[] = [];

      for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
        let page;
        try {
          page = await doc.getPage(pageNum);
          const content = await page.getTextContent();
          const text = content.items.map((item) => ("str" in item ? (item as TextItem).str : "")).join(" ");
          const haystack = text.toLowerCase();

          let from = 0;
          let idx = haystack.indexOf(needle, from);
          while (idx !== -1) {
            const start = Math.max(0, idx - EXCERPT_RADIUS);
            const end = Math.min(text.length, idx + needle.length + EXCERPT_RADIUS);
            const prefix = start > 0 ? "…" : "";
            const suffix = end < text.length ? "…" : "";
            results.push({
              excerpt: `${prefix}${text.slice(start, end).trim()}${suffix}`,
              target: pageNum,
              label: `Page ${pageNum}`,
            });
            if (results.length >= MAX_RESULTS) return results;
            from = idx + needle.length;
            idx = haystack.indexOf(needle, from);
          }
        } catch {
          // Skip unreadable pages, keep scanning the rest.
        } finally {
          page?.cleanup?.();
        }
      }

      return results;
    },
  };
}
