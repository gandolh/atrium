import { StringDecoder } from "node:string_decoder";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import type { CatalogEntry, CatalogFileWriter } from "./store.js";

const BATCH_SIZE = 500;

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
  push(text: string): string[][];
  end(): string[][];
}

export function createCsvReader(): CsvReader {
  let field = "";
  let record: string[] = [];
  let quoted = false;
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
            break;
          case '"':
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

export function catalogColumns(header: readonly string[]): ColumnIndex {
  const index = {} as ColumnIndex;
  for (const [key, name] of Object.entries(COLUMNS) as [keyof typeof COLUMNS, string][]) {
    const at = header.findIndex((column) => column.trim() === name);
    if (at === -1) throw new Error(`the catalog CSV has no "${name}" column`);
    index[key] = at;
  }
  return index;
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

function creatorName(raw: string): string | null {
  if (/\[[^\]]*\]$/.test(raw)) return null;
  const parts = raw.split(",").map((part) => part.trim());
  while (parts.length > 1 && /\d/.test(parts[parts.length - 1] ?? "")) parts.pop();
  const name = parts.join(", ");
  return name === "" ? null : name;
}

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
