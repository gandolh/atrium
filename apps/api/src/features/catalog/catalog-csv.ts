import { StringDecoder } from "node:string_decoder";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import type { CatalogEntry, CatalogFileWriter } from "./store.js";

/**
 * Reading Project Gutenberg's catalog feed, `pg_catalog.csv.gz`: one record a
 * book, with the columns `Text#, Type, Issued, Title, Language, Authors,
 * Subjects, LoCC, Bookshelves`. Lists inside a column are `; `-separated, and
 * a title can run over two lines inside its quotes.
 *
 * The feed is streamed: gunzipped, decoded and parsed chunk by chunk, and
 * written in batches, so the whole CSV is never in memory at once.
 */

/** A batch is one transaction in the new file; a few hundred keep each one short. */
const BATCH_SIZE = 500;

/** The columns the import reads. A feed without one of them is refused, and the old copy kept. */
const COLUMNS = {
  id: "Text#",
  type: "Type",
  issued: "Issued",
  title: "Title",
  languages: "Language",
  authors: "Authors",
  subjects: "Subjects",
  bookshelves: "Bookshelves",
} as const;

type ColumnIndex = Record<keyof typeof COLUMNS, number>;

export interface CsvReader {
  /** Feed the next piece of text; answers the records it completed. */
  push(text: string): string[][];
  /** The text is over: answers the last record when the text did not end on a line break. */
  end(): string[][];
}

/**
 * An incremental RFC 4180 reader: commas, quoted fields with `""` for a quote
 * and line breaks inside, CRLF or LF. Text can be cut anywhere, a `""` pair
 * across two pushes included. Blank lines are skipped.
 */
export function createCsvReader(): CsvReader {
  let field = "";
  let record: string[] = [];
  let quoted = false;
  // A quote ended the last push inside a quoted field: `""` or the closing quote, decided by the next character.
  let quoteAtEnd = false;
  const special = /[,\n\r"]/g;

  const endRecord = (out: string[][]) => {
    record.push(field);
    if (record.length > 1 || record[0] !== "") out.push(record);
    record = [];
    field = "";
  };

  return {
    push(text) {
      const out: string[][] = [];
      let at = 0;
      if (quoteAtEnd) {
        quoteAtEnd = false;
        if (text.startsWith('"')) {
          field += '"';
          at = 1;
        } else {
          quoted = false;
        }
      }
      while (at < text.length) {
        if (quoted) {
          const quote = text.indexOf('"', at);
          if (quote === -1) {
            field += text.slice(at);
            break;
          }
          field += text.slice(at, quote);
          if (quote + 1 === text.length) {
            quoteAtEnd = true;
            break;
          }
          if (text[quote + 1] === '"') {
            field += '"';
            at = quote + 2;
          } else {
            quoted = false;
            at = quote + 1;
          }
          continue;
        }
        special.lastIndex = at;
        const found = special.exec(text);
        if (found === null) {
          field += text.slice(at);
          break;
        }
        field += text.slice(at, found.index);
        at = found.index + 1;
        switch (found[0]) {
          case ",":
            record.push(field);
            field = "";
            break;
          case "\n":
            endRecord(out);
            break;
          case "\r":
            // CRLF: the LF ends the record.
            break;
          case '"':
            // A quote opens a quoted field only at its start; elsewhere it is text.
            if (field === "") quoted = true;
            else field += '"';
            break;
        }
      }
      return out;
    },
    end() {
      if (quoteAtEnd) {
        quoteAtEnd = false;
        quoted = false;
      }
      if (quoted) throw new Error("the catalog CSV ended inside a quoted field");
      const out: string[][] = [];
      if (field !== "" || record.length > 0) endRecord(out);
      return out;
    },
  };
}

/** Where each column the import reads sits in the header. Throws when one is missing. */
export function catalogColumns(header: readonly string[]): ColumnIndex {
  const index = {} as ColumnIndex;
  for (const [key, name] of Object.entries(COLUMNS) as [keyof typeof COLUMNS, string][]) {
    const at = header.findIndex((column) => column.trim() === name);
    if (at === -1) throw new Error(`the catalog CSV has no "${name}" column`);
    index[key] = at;
  }
  return index;
}

/** A `; `-separated list, trimmed, without empty entries. */
function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

/**
 * A creator's name as a person reads it: `Dickens, Charles, 1812-1870` is
 * `Dickens, Charles` and `Homer, 751? BCE-651? BCE` is `Homer`. Null for a
 * contributor, whom the feed marks with a role (`Leech, John, 1817-1864
 * [Illustrator]`, `[Editor]`, `[Translator]`): a book's authors are its
 * creators, as Gutenberg's own pages list them.
 */
function creatorName(raw: string): string | null {
  if (/\[[^\]]*\]$/.test(raw)) return null;
  const parts = raw.split(",").map((part) => part.trim());
  while (parts.length > 1 && /\d/.test(parts[parts.length - 1] ?? "")) parts.pop();
  const name = parts.join(", ");
  return name === "" ? null : name;
}

/** A title's lines (a title and its subtitle) on one line: `Title: Subtitle`. */
function oneLine(title: string): string {
  const lines = title
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
  return lines.reduce(
    (joined, line) => (joined === "" ? line : `${joined}${/[:;,.!?]$/.test(joined) ? " " : ": "}${line}`),
    "",
  );
}

/** One record as a catalog entry, or null when its id is not a positive integer (a stray line). */
export function toCatalogEntry(record: readonly string[], columns: ColumnIndex): CatalogEntry | null {
  const rawId = record[columns.id]?.trim() ?? "";
  if (!/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    id,
    type: record[columns.type]?.trim() ?? "",
    issued: record[columns.issued]?.trim() ?? "",
    title: oneLine(record[columns.title] ?? "") || "Untitled",
    authors: list(record[columns.authors])
      .map(creatorName)
      .filter((name) => name !== null),
    subjects: list(record[columns.subjects]),
    bookshelves: list(record[columns.bookshelves]),
    languages: list(record[columns.languages]).map((code) => code.toLowerCase()),
  };
}

/**
 * Stream a gzipped catalog CSV into `writer`, in batches. Throws when the feed
 * is not gzip, lacks a column, ends inside a quote or holds no book; the
 * caller then discards the file and keeps the old copy.
 */
export async function importCatalogCsv(gzipped: AsyncIterable<Uint8Array>, writer: CatalogFileWriter): Promise<void> {
  const reader = createCsvReader();
  const decoder = new StringDecoder("utf8");
  let columns: ColumnIndex | null = null;
  let batch: CatalogEntry[] = [];
  let books = 0;

  const take = (records: string[][]) => {
    for (const record of records) {
      if (columns === null) {
        if (record[0]?.startsWith("﻿")) record[0] = record[0].slice(1);
        columns = catalogColumns(record);
        continue;
      }
      const entry = toCatalogEntry(record, columns);
      if (entry === null) continue;
      batch.push(entry);
      if (batch.length >= BATCH_SIZE) flush();
    }
  };
  const flush = () => {
    if (batch.length === 0) return;
    writer.add(batch);
    books += batch.length;
    batch = [];
  };

  await pipeline(gzipped, createGunzip(), async (csv: AsyncIterable<Buffer>) => {
    for await (const chunk of csv) take(reader.push(decoder.write(chunk)));
    take(reader.push(decoder.end()));
    take(reader.end());
  });
  flush();
  if (columns === null || books === 0) throw new Error("the catalog CSV held no books");
}
