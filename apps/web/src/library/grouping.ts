import type { LibraryBook, LibraryGroup } from "@ebook-reader/shared";

export interface BookGroup {
  key: string;
  label: string;
  books: LibraryBook[];
}

export const UNKNOWN_GROUP = "Unknown";

export function groupValueOf(book: LibraryBook, groupBy: Exclude<LibraryGroup, "none">): string | null {
  if (groupBy === "author") {
    const author = book.author?.trim();
    return author ? author : null;
  }
  if (groupBy === "series") {
    const series = book.series?.trim();
    return series ? series : null;
  }
  const first = book.subjects?.find((s) => s.trim().length > 0);
  return first ? first.trim() : null;
}

export function groupBooks(books: LibraryBook[], groupBy: LibraryGroup): BookGroup[] {
  if (groupBy === "none") {
    return [{ key: "", label: "", books }];
  }

  const byKey = new Map<string, { label: string; books: LibraryBook[] }>();
  for (const book of books) {
    const raw = groupValueOf(book, groupBy);
    const label = raw ?? UNKNOWN_GROUP;
    const key = raw ? raw.toLocaleLowerCase() : UNKNOWN_GROUP;
    const bucket = byKey.get(key);
    if (bucket) bucket.books.push(book);
    else byKey.set(key, { label, books: [book] });
  }

  const groups: BookGroup[] = Array.from(byKey, ([key, { label, books: groupBooksList }]) => ({
    key,
    label,
    books: groupBy === "series" ? orderBySeriesIndex(groupBooksList) : groupBooksList,
  }));

  groups.sort((a, b) => {
    if (a.key === UNKNOWN_GROUP) return b.key === UNKNOWN_GROUP ? 0 : 1;
    if (b.key === UNKNOWN_GROUP) return -1;
    return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
  });

  return groups;
}

function orderBySeriesIndex(books: LibraryBook[]): LibraryBook[] {
  return books
    .map((book, i) => ({ book, i }))
    .sort((a, b) => {
      const ai = a.book.seriesIndex;
      const bi = b.book.seriesIndex;
      if (ai == null && bi == null) return a.i - b.i;
      if (ai == null) return 1;
      if (bi == null) return -1;
      return ai - bi || a.i - b.i;
    })
    .map((entry) => entry.book);
}
