import type { LibraryBook } from "@ebook-reader/shared";

import { groupValueOf } from "./grouping";

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

function tokenize(value: string): string[] {
  return fold(value).split(/\s+/).filter(Boolean);
}

function searchableFields(book: LibraryBook): string[] {
  const fields = [book.title, book.format, ...(book.subjects ?? [])];
  const author = groupValueOf(book, "author");
  const series = groupValueOf(book, "series");
  if (author) fields.push(author);
  if (series) fields.push(series);
  return fields;
}

export function matchesQuery(book: LibraryBook, query: string): boolean {
  const terms = tokenize(query);
  if (terms.length === 0) return true;
  const tokens = searchableFields(book).flatMap(tokenize);
  return terms.every((term) => tokens.some((token) => token.startsWith(term)));
}
