import Database from "better-sqlite3";

/**
 * SQL for Atrium's copy of the Project Gutenberg catalog (D64): `catalog.db`,
 * a SQLite file of its own beside `library.db`, so dropping it touches nobody's
 * library.
 *
 * A copy is written once and then only read, apart from the download counts.
 * The import builds a whole new file with `createCatalogFile` and the refresh
 * renames it over the old one (`refresh.service.ts`), so a search reads either
 * the old copy or the new one, never half of either.
 *
 * Search goes through an FTS5 index over title, authors, subjects and
 * bookshelves. The index is contentless: the books table holds what a result
 * shows, the index only finds ids.
 */

/** Bump when the tables change: a copy of another version is rebuilt, never read. */
const SCHEMA_VERSION = "1";

/** One book as an import writes it. */
export interface CatalogEntry {
  /** The Project Gutenberg id. */
  id: number;
  /** Gutenberg's `Type`: `Text` for a book; `Sound`, `Image`, `Dataset` and the rest have no EPUB. */
  type: string;
  /** Release date, `YYYY-MM-DD`. */
  issued: string;
  title: string;
  /** The creators, as `Dickens, Charles`: no dates, no illustrators, editors or translators. */
  authors: string[];
  subjects: string[];
  /** Searchable through `topic`, never shown. */
  bookshelves: string[];
  /** ISO 639 codes. */
  languages: string[];
}

/** One book as a search returns it. */
export interface CatalogBookRow {
  id: number;
  type: string;
  title: string;
  authors: string[];
  subjects: string[];
  languages: string[];
  /** 0 until the first count import, and for a book newer than the counts. */
  downloads: number;
}

/** `downloads` is the most downloaded first; `newest` and `oldest` go by Gutenberg id. */
export type CatalogOrder = "downloads" | "newest" | "oldest";

export interface CatalogSearch {
  /** Each must start a word of the title or of an author's name. Empty for no text search. */
  words: string[];
  /** Words that must appear together, in order, in a subject or a bookshelf; the last may be a prefix. Empty for none. */
  topic: string[];
  /** A book in any one of these languages matches. Empty for every language. */
  languages: string[];
  order: CatalogOrder;
  limit: number;
  offset: number;
}

/** A copy of the catalog, open for searches. */
export interface CatalogStore {
  /** One page of the books that match, and how many match in all. */
  search(query: CatalogSearch): { rows: CatalogBookRow[]; count: number };
  get(id: number): CatalogBookRow | undefined;
  /** When this copy's books were imported, ISO 8601. */
  importedAt(): string;
  /** When its download counts were, or null before the first count import. */
  countsImportedAt(): string | null;
  /**
   * Set every book's download count in one transaction: a search sees all the
   * old counts or all the new ones. A book the counts leave out goes to 0.
   * Answers how many books got a count.
   */
  setDownloadCounts(counts: ReadonlyMap<number, number>, at: string): number;
  close(): void;
}

/** A new copy being written. Nothing reads it until the refresh renames it into place. */
export interface CatalogFileWriter {
  /** Add one batch of books, in one transaction. */
  add(entries: readonly CatalogEntry[]): void;
  /** Take each book's download count, and the counts' date, from the copy at `path` (the one being replaced). */
  copyDownloadCounts(path: string): void;
  /** Merge the index, stamp the copy and close the file. Answers the number of books. */
  finish(importedAt: string): number;
  /** Close an unfinished file; the caller deletes it. */
  close(): void;
}

interface BookRecord {
  id: number;
  type: string;
  title: string;
  authors: string;
  subjects: string;
  languages: string;
  downloads: number;
}

const BOOK_COLUMNS = "id, type, title, authors, subjects, languages, downloads";

/** A JSON array of strings written by `add`; anything else reads as empty rather than failing a search. */
function stringList(json: string): string[] {
  const value: unknown = JSON.parse(json);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function toRow(record: BookRecord): CatalogBookRow {
  return {
    id: record.id,
    type: record.type,
    title: record.title,
    authors: stringList(record.authors),
    subjects: stringList(record.subjects),
    languages: stringList(record.languages),
    downloads: record.downloads,
  };
}

/** An FTS5 string: double quotes inside are doubled. */
const ftsString = (text: string) => `"${text.replaceAll('"', '""')}"`;

/**
 * The MATCH expression for a search, or null when it has neither words nor a
 * topic. Every word is a quoted prefix (`"dick"*`), so user input is never FTS
 * syntax, and the column filters keep words on title and authors and the topic
 * on subjects and bookshelves, as the catalog's `q` and `topic` always meant.
 */
function matchExpression(query: CatalogSearch): string | null {
  const parts: string[] = [];
  if (query.words.length > 0) {
    parts.push(`{title authors} : (${query.words.map((word) => `${ftsString(word)}*`).join(" AND ")})`);
  }
  if (query.topic.length > 0) {
    parts.push(`{subjects bookshelves} : ${ftsString(query.topic.join(" "))}*`);
  }
  return parts.length === 0 ? null : parts.map((part) => `(${part})`).join(" AND ");
}

const ORDER_BY: Record<CatalogOrder, string> = {
  downloads: "downloads DESC, id ASC",
  newest: "id DESC",
  oldest: "id ASC",
};

/**
 * Open the copy at `path`. Throws when there is no file, when it is not a
 * catalog, or when it was written by another schema version: the caller then
 * imports a new one.
 */
export function openCatalogStore(path: string): CatalogStore {
  const db = new Database(path, { fileMustExist: true });
  try {
    const meta = new Map(
      (db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[]).map((row) => [
        row.key,
        row.value,
      ]),
    );
    if (meta.get("schema") !== SCHEMA_VERSION) {
      throw new Error(
        `${path} holds catalog schema ${meta.get("schema") ?? "none"}; this build reads ${SCHEMA_VERSION}`,
      );
    }
    const importedAt = meta.get("imported_at");
    if (importedAt === undefined) throw new Error(`${path} was never finished`);
    let countsAt = meta.get("counts_imported_at") ?? null;

    const getBook = db.prepare(`SELECT ${BOOK_COLUMNS} FROM books WHERE id = ?`);
    const zeroCounts = db.prepare("UPDATE books SET downloads = 0");
    const setCount = db.prepare("UPDATE books SET downloads = ? WHERE id = ?");
    const stampCounts = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('counts_imported_at', ?)");
    const writeCounts = db.transaction((counts: ReadonlyMap<number, number>, at: string) => {
      zeroCounts.run();
      let counted = 0;
      for (const [id, downloads] of counts) counted += setCount.run(downloads, id).changes;
      stampCounts.run(at);
      return counted;
    });

    // A dozen statement shapes at most (a match or not, languages or not, three orders); each is prepared once.
    const prepared = new Map<string, Database.Statement>();
    const statement = (sql: string) => {
      let found = prepared.get(sql);
      if (found === undefined) {
        found = db.prepare(sql);
        prepared.set(sql, found);
      }
      return found;
    };

    return {
      search(query) {
        const match = matchExpression(query);
        const where: string[] = [];
        const params: (string | number)[] = [];
        if (match !== null) {
          where.push("id IN (SELECT rowid FROM books_fts WHERE books_fts MATCH ?)");
          params.push(match);
        }
        if (query.languages.length > 0) {
          // One JSON parameter rather than one per language, so the statement's shape never depends on the list.
          where.push("id IN (SELECT book_id FROM book_languages WHERE language IN (SELECT value FROM json_each(?)))");
          params.push(JSON.stringify(query.languages));
        }
        const filter = where.length > 0 ? ` WHERE ${where.join(" AND ")}` : "";
        const { count } = statement(`SELECT count(*) AS count FROM books${filter}`).get(...params) as { count: number };
        const records = statement(
          `SELECT ${BOOK_COLUMNS} FROM books${filter} ORDER BY ${ORDER_BY[query.order]} LIMIT ? OFFSET ?`,
        ).all(...params, query.limit, query.offset) as BookRecord[];
        return { rows: records.map(toRow), count };
      },
      get(id) {
        const record = getBook.get(id) as BookRecord | undefined;
        return record === undefined ? undefined : toRow(record);
      },
      importedAt: () => importedAt,
      countsImportedAt: () => countsAt,
      setDownloadCounts(counts, at) {
        const counted = writeCounts(counts, at);
        countsAt = at;
        // The planner's statistics follow the counts, so Popular keeps reading the downloads index in order.
        db.exec("ANALYZE");
        return counted;
      },
      close: () => db.close(),
    };
  } catch (err) {
    db.close();
    throw err;
  }
}

/**
 * Start a new copy at `path`, which must not exist. Written without a journal
 * and without syncs: a crash mid-import leaves a broken file the next import
 * deletes, never a broken live copy.
 */
export function createCatalogFile(path: string): CatalogFileWriter {
  const db = new Database(path);
  db.pragma("journal_mode = OFF");
  db.pragma("synchronous = OFF");
  db.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE books (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL,
      issued TEXT NOT NULL,
      title TEXT NOT NULL,
      authors TEXT NOT NULL,
      subjects TEXT NOT NULL,
      languages TEXT NOT NULL,
      downloads INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE book_languages (
      language TEXT NOT NULL,
      book_id INTEGER NOT NULL,
      PRIMARY KEY (language, book_id)
    ) WITHOUT ROWID;
    CREATE VIRTUAL TABLE books_fts USING fts5(
      title, authors, subjects, bookshelves,
      content = '', columnsize = 0, tokenize = 'unicode61 remove_diacritics 2'
    );
  `);

  const insertBook = db.prepare(
    "INSERT INTO books (id, type, issued, title, authors, subjects, languages) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertLanguage = db.prepare("INSERT OR IGNORE INTO book_languages (language, book_id) VALUES (?, ?)");
  const insertIndex = db.prepare(
    "INSERT INTO books_fts (rowid, title, authors, subjects, bookshelves) VALUES (?, ?, ?, ?, ?)",
  );
  const seen = new Set<number>();
  const add = db.transaction((entries: readonly CatalogEntry[]) => {
    for (const entry of entries) {
      // A contentless index cannot drop a row, so a repeated id keeps its first index entry.
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      insertBook.run(
        entry.id,
        entry.type,
        entry.issued,
        entry.title,
        JSON.stringify(entry.authors),
        JSON.stringify(entry.subjects),
        JSON.stringify(entry.languages),
      );
      for (const language of entry.languages) insertLanguage.run(language, entry.id);
      insertIndex.run(
        entry.id,
        entry.title,
        entry.authors.join("; "),
        entry.subjects.join("; "),
        entry.bookshelves.join("; "),
      );
    }
  });

  return {
    add,
    copyDownloadCounts(previous) {
      db.prepare("ATTACH DATABASE ? AS previous").run(previous);
      try {
        db.exec(
          "UPDATE main.books AS book SET downloads = old.downloads FROM previous.books AS old WHERE old.id = book.id",
        );
        db.exec("INSERT INTO meta (key, value) SELECT key, value FROM previous.meta WHERE key = 'counts_imported_at'");
      } finally {
        db.exec("DETACH DATABASE previous");
      }
    },
    finish(importedAt) {
      db.exec("CREATE INDEX books_by_downloads ON books (downloads DESC, id)");
      // Merge the index's segments into one: smaller, and faster to search.
      db.exec("INSERT INTO books_fts (books_fts) VALUES ('optimize')");
      const stamp = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
      stamp.run("schema", SCHEMA_VERSION);
      stamp.run("imported_at", importedAt);
      const { books } = db.prepare("SELECT count(*) AS books FROM books").get() as { books: number };
      // Statistics for the planner (it then pages Popular off the downloads index), and the file compacted.
      db.exec("ANALYZE");
      db.exec("VACUUM");
      db.close();
      return books;
    },
    close() {
      if (db.open) db.close();
    },
  };
}
