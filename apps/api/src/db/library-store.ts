import type { Knex } from "knex";
import type { ConvertStatus, FileType, LibrarySort } from "@ebook-reader/shared";
import { kindForFormat } from "@ebook-reader/shared";
import { knex } from "./knex.js";
import type { BookRow, NewBookRow } from "./library-types.js";

function selectBooks(db: Knex = knex): Knex.QueryBuilder<BookRow, BookRow[]> {
  return db({ b: "books" }).select(
    "b.*",
    db.raw("(SELECT c.id FROM books c WHERE c.converted_from = b.id) AS converted_to"),
  );
}

const NOT_CONVERTED = "b.converted_from IS NULL";

export async function insertBook(row: NewBookRow): Promise<void> {
  await knex("books").insert(row);
}

export async function getBook(id: string): Promise<BookRow | undefined> {
  return await selectBooks().where("b.id", id).first();
}

export async function listBooks(sort: LibrarySort): Promise<BookRow[]> {
  const query = selectBooks().whereRaw(NOT_CONVERTED);
  if (sort === "title") {
    return await query.orderByRaw("b.title COLLATE NOCASE ASC");
  }
  if (sort === "author") {
    return await query.orderByRaw("b.author COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC");
  }
  return await query.orderByRaw(`COALESCE(
      (SELECT MAX(x.last_opened_at) FROM books x
        WHERE x.id = b.id OR x.converted_from = b.id),
      b.last_opened_at, b.created_at
    ) DESC`);
}

export async function touchOpened(id: string, now: string): Promise<void> {
  await knex("books").where({ id }).update({ last_opened_at: now });
}

export async function deleteBook(id: string, db: Knex = knex): Promise<void> {
  await db("books").where({ id }).delete();
}

export async function listBooksNeedingMetadata(): Promise<BookRow[]> {
  return await selectBooks().whereNull("b.subjects");
}

export async function updateBookMetadata(
  id: string,
  meta: {
    series: string | null;
    seriesIndex: number | null;
    subjects: string[];
    author: string | null;
  },
): Promise<void> {
  await knex("books")
    .where({ id })
    .update({
      series: meta.series,
      series_index: meta.seriesIndex,
      subjects: JSON.stringify(meta.subjects),
      author: knex.raw("COALESCE(author, ?)", [meta.author]),
    });
}

export async function setBookMetadata(
  ids: readonly string[],
  fields: Partial<Pick<BookRow, "title" | "author" | "series" | "series_index">>,
): Promise<void> {
  if (ids.length === 0 || Object.keys(fields).length === 0) return;
  await knex("books").whereIn("id", ids).update(fields);
}

export async function updatePublishedBook(id: string, title: string, sizeBytes: number): Promise<void> {
  await knex("books").where({ id }).update({ title, size_bytes: sizeBytes });
}

export async function getConvertedBook(sourceBookId: string): Promise<BookRow | undefined> {
  return await selectBooks().where("b.converted_from", sourceBookId).first();
}

export async function getLinkedBook(row: BookRow): Promise<BookRow | undefined> {
  if (row.converted_from !== null) return getBook(row.converted_from);
  return row.converted_to !== null ? getBook(row.converted_to) : undefined;
}

export async function insertConvertedBook(args: {
  id: string;
  sourceBookId: string;
  format: FileType;
  sizeBytes: number;
  now: string;
  status: ConvertStatus;
}): Promise<void> {
  await knex.transaction(async (trx) => {
    const source = await selectBooks(trx).where("b.id", args.sourceBookId).first();
    if (!source) throw new Error(`Cannot convert unknown book ${args.sourceBookId}`);

    await trx("books").insert({
      id: args.id,
      title: source.title,
      author: source.author,
      format: args.format,
      size_bytes: args.sizeBytes,
      progress: 0,
      created_at: args.now,
      last_opened_at: null,
      series: source.series,
      series_index: source.series_index,
      subjects: source.subjects ?? "[]",
      source: source.source,
      source_id: source.source_id,
      kind: kindForFormat(args.format),
      duration_seconds: null,
      converted_from: args.sourceBookId,
    });
    await setConvertStatus(args.sourceBookId, args.status, null, trx);
  });
}

export async function deleteConvertedBook(id: string, sourceBookId: string): Promise<boolean> {
  return await knex.transaction(async (trx) => {
    const deleted = await trx("books").where({ id }).delete();
    if (deleted > 0) await resetConvert(sourceBookId, trx);
    return deleted > 0;
  });
}

export async function claimConvertSlot(id: string, now: string): Promise<boolean> {
  const changed = await knex("books")
    .where({ id })
    .whereNotExists(knex("books as other").select(knex.raw("1")).where("other.convert_status", "running"))
    .update({ convert_status: "running", convert_error: null, convert_started_at: now });
  return changed > 0;
}

export async function setConvertStatus(
  id: string,
  status: ConvertStatus,
  error: string | null = null,
  db: Knex = knex,
): Promise<void> {
  await db("books").where({ id }).update({ convert_status: status, convert_error: error });
}

export async function resetConvert(id: string, db: Knex = knex): Promise<void> {
  await db("books").where({ id }).update({ convert_status: "none", convert_error: null, convert_started_at: null });
}

export async function getRunningConvert(): Promise<BookRow | undefined> {
  return await selectBooks().where("b.convert_status", "running").orderBy("b.convert_started_at", "asc").first();
}
