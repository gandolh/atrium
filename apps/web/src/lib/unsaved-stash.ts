import { notePageSchema, type NotePage } from "@ebook-reader/shared";

const PREFIX = "atrium.latex-unsaved:";

export interface StashOwner {
  accountId: string;
  profileId: string;
  projectId: string;
}

export interface StashedSource {
  text: string;
  at: number;
}

function keyFor(owner: StashOwner, path: string): string {
  return PREFIX + JSON.stringify([owner.accountId, owner.profileId, owner.projectId, path]);
}

export function writeStash(owner: StashOwner, path: string, text: string): void {
  try {
    localStorage.setItem(keyFor(owner, path), JSON.stringify({ text, at: Date.now() }));
  } catch {
    /* the copy is best-effort */
  }
}

export function readStash(owner: StashOwner, path: string): StashedSource | null {
  try {
    const raw = localStorage.getItem(keyFor(owner, path));
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Partial<StashedSource>;
    if (typeof parsed.text !== "string" || typeof parsed.at !== "number") return null;
    return { text: parsed.text, at: parsed.at };
  } catch {
    return null;
  }
}

export function clearStash(owner: StashOwner, path: string): void {
  try {
    localStorage.removeItem(keyFor(owner, path));
  } catch {
    /* best-effort */
  }
}

function discardOtherLatexCopies(accountId: string): void {
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      let owner: unknown;
      try {
        owner = (JSON.parse(key.slice(PREFIX.length)) as unknown[])[0];
      } catch {
        owner = undefined;
      }
      if (owner !== accountId) doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
  } catch {
    /* best-effort */
  }
}

const DB_NAME = "atrium-unsaved";
const DB_VERSION = 1;
const NOTES_STORE = "notes";

export interface NoteStashOwner {
  accountId: string;
  profileId: string;
  noteId: string;
}

export interface StashedNote {
  title: string;
  pages: NotePage[];
  at: number;
}

function noteKey(owner: NoteStashOwner): [string, string, string] {
  return [owner.accountId, owner.profileId, owner.noteId];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") throw new Error("IndexedDB unavailable");
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(NOTES_STORE)) {
        req.result.createObjectStore(NOTES_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

async function inNotesStore<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(NOTES_STORE, mode);
    const req = op(tx.objectStore(NOTES_STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function writeNoteStash(owner: NoteStashOwner, draft: { title: string; pages: NotePage[] }): Promise<void> {
  const record: StashedNote = { title: draft.title, pages: draft.pages, at: Date.now() };
  return inNotesStore("readwrite", (store) => {
    store.put(record, noteKey(owner));
  }).then(
    () => undefined,
    () => undefined,
  );
}

export async function readNoteStash(owner: NoteStashOwner): Promise<StashedNote | null> {
  try {
    const raw = (await inNotesStore("readonly", (store) => store.get(noteKey(owner)))) as
      Partial<StashedNote> | undefined;
    if (!raw || typeof raw.title !== "string" || typeof raw.at !== "number") return null;
    const pages = notePageSchema.array().safeParse(raw.pages);
    if (!pages.success) return null;
    return { title: raw.title, pages: pages.data, at: raw.at };
  } catch {
    return null;
  }
}

export function clearNoteStash(owner: NoteStashOwner): Promise<void> {
  return inNotesStore("readwrite", (store) => {
    store.delete(noteKey(owner));
  }).then(
    () => undefined,
    () => undefined,
  );
}

async function discardOtherNoteCopies(accountId: string): Promise<void> {
  try {
    await inNotesStore("readwrite", (store) => {
      const cursorReq = store.openKeyCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const owner = Array.isArray(cursor.key) ? cursor.key[0] : undefined;
        if (owner !== accountId) store.delete(cursor.primaryKey);
        cursor.continue();
      };
    });
  } catch {
    /* best-effort */
  }
}

export function discardOtherAccounts(accountId: string): void {
  discardOtherLatexCopies(accountId);
  void discardOtherNoteCopies(accountId);
}
