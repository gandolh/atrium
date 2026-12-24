import type { LibraryBook, LibraryGroup } from "@ebook-reader/shared";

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
