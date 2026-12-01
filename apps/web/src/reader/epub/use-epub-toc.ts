import { useMemo } from "react";
import type { NavItem } from "epubjs";

import type { TocEntry } from "../chrome";

export function useEpubToc(toc: NavItem[]): TocEntry[] {
  return useMemo(() => {
    const flat: TocEntry[] = [];
    let counter = 0;

    const walk = (items: NavItem[], depth: number) => {
      for (const item of items) {
        flat.push({
          id: `epub-toc-${counter++}`,
          label: item.label.trim(),
          depth,
          target: item.href,
        });
        if (item.subitems && item.subitems.length > 0) {
          walk(item.subitems, depth + 1);
        }
      }
    };

    walk(toc, 0);
    return flat;
  }, [toc]);
}
