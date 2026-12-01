import Database from "better-sqlite3";

const SCHEMA_VERSION = "1";

export interface CatalogEntry {
  id: number;
  type: string;
  issued: string;
  title: string;
  authors: string[];
  subjects: string[];
  bookshelves: string[];
  languages: string[];
}

export interface CatalogBookRow {
  id: number;
  type: string;
  title: string;
  authors: string[];
  subjects: string[];
  languages: string[];
  downloads: number;
}

export type CatalogOrder = "downloads" | "newest" | "oldest";

export interface CatalogSearch {
  words: string[];
  topic: string[];
  languages: string[];
  order: CatalogOrder;
  limit: number;
  offset: number;
}

export interface CatalogStore {
  search(query: CatalogSearch): { rows: CatalogBookRow[]; count: number };
  get(id: number): CatalogBookRow | undefined;
  importedAt(): string;
  countsImportedAt(): string | null;
  setDownloadCounts(counts: ReadonlyMap<number, number>, at: string): number;
  close(): void;
}

export interface CatalogFileWriter {
  add(entries: readonly CatalogEntry[]): void;
  copyDownloadCounts(path: string): void;
  finish(importedAt: string): number;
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

const ftsString = (text: string) => `"${text.replaceAll('"', '""')}"`;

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
      db.exec("INSERT INTO books_fts (books_fts) VALUES ('optimize')");
      const stamp = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
      stamp.run("schema", SCHEMA_VERSION);
      stamp.run("imported_at", importedAt);
      const { books } = db.prepare("SELECT count(*) AS books FROM books").get() as { books: number };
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
