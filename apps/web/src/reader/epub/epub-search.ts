import type { Book, NavItem } from "epubjs";

import type { SearchMatch, SearchProvider } from "../chrome";

interface EpubFindMatch {
  cfi: string;
  excerpt: string;
}

interface SectionLike {
  load(request?: unknown): Promise<Document> | Document;
  find(query: string): EpubFindMatch[];
  unload(): void;
  href?: string;
}

function buildHrefLabels(toc: NavItem[]): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (item.href) {
        const base = item.href.split("#")[0];
        if (base && !map.has(base)) map.set(base, item.label.trim());
        const name = base?.split("/").pop();
        if (name && !map.has(name)) map.set(name, item.label.trim());
      }
      if (item.subitems && item.subitems.length > 0) walk(item.subitems);
    }
  };
  walk(toc);
  return map;
}

function labelForHref(hrefLabels: Map<string, string>, href: string | undefined): string | undefined {
  if (!href) return undefined;
  const [base = ""] = href.split("#");
  return hrefLabels.get(base) ?? hrefLabels.get(base.split("/").pop() ?? "");
}

export function createEpubSearchProvider(book: Book): SearchProvider {
  return {
    async search(query: string): Promise<SearchMatch[]> {
      await book.ready;

      let hrefLabels = new Map<string, string>();
      try {
        const nav = await book.loaded.navigation;
        hrefLabels = buildHrefLabels(nav.toc);
      } catch {
        // No nav / TOC — proceed without chapter labels.
      }

      const results: SearchMatch[] = [];
      const sections: SectionLike[] = [];
      book.spine.each((section: SectionLike) => {
        sections.push(section);
      });

      const MAX_RESULTS = 400;

      for (const section of sections) {
        try {
          await section.load(book.load.bind(book));
          const found = section.find(query);
          if (found.length > 0) {
            const label = labelForHref(hrefLabels, section.href);
            for (const m of found) {
              results.push({ excerpt: m.excerpt, target: m.cfi, label });
              if (results.length >= MAX_RESULTS) break;
            }
          }
        } catch {
          // Skip sections that fail to load/parse — keep searching the rest.
        } finally {
          try {
            section.unload();
          } catch {
            /* ignore */
          }
        }
        if (results.length >= MAX_RESULTS) break;
      }

      return results;
    },
  };
}
