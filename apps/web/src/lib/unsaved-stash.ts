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
  /** The copy that was still on offer when this one was written. */
  before?: StashedSource;
  /** It was on the server, and "Keep mine" saved another text over it. */
  replaced?: boolean;
}

const MOST_BEFORE = 3;

function newestOf(copy: StashedSource | undefined, count: number): StashedSource | undefined {
  if (!copy || count === 0) return undefined;
  return { text: copy.text, at: copy.at, before: newestOf(copy.before, count - 1), replaced: copy.replaced };
}

function keyFor(owner: StashOwner, path: string, editorId?: string): string {
  const file = [owner.accountId, owner.profileId, owner.projectId, path];
  return PREFIX + JSON.stringify(editorId === undefined ? file : [...file, editorId]);
}

/** Every open editor has its own entry. The ones from before 2026-12-23 name no editor. */
function keysOf(owner: StashOwner, path: string): string[] {
  const file = keyFor(owner, path);
  const start = `${file.slice(0, -1)},`;
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
  return keys.filter((key) => key === file || key.startsWith(start));
}

export function writeStash(
  owner: StashOwner,
  path: string,
  editorId: string,
  { text, at, before, replaced }: StashedSource,
): void {
  // The newest text matters most: where there is no room for the older ones too, it is kept alone.
  for (const older of [newestOf(before, MOST_BEFORE), undefined]) {
    try {
      localStorage.setItem(keyFor(owner, path, editorId), JSON.stringify({ text, at, before: older, replaced }));
      return;
    } catch {
      /* the copy is best-effort */
    }
  }
}

function toSource(value: unknown): StashedSource | null {
  const raw = value as Partial<StashedSource> | null | undefined;
  if (typeof raw?.text !== "string" || typeof raw.at !== "number") return null;
  const before = toSource(raw.before) ?? undefined;
  return { text: raw.text, at: raw.at, before, ...(raw.replaced === true ? { replaced: true } : {}) };
}

function readEntry(key: string): StashedSource | null {
  try {
    return toSource(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return null;
  }
}

function listOf(copy: StashedSource | undefined): StashedSource[] {
  return copy ? [copy, ...listOf(copy.before)] : [];
}

/** The copies of every editor that had the file open, the newest first and each text once. */
export function readStash(owner: StashOwner, path: string): StashedSource | null {
  try {
    const entries = keysOf(owner, path).flatMap((key) => readEntry(key) ?? []);
    const copies = entries.sort((a, b) => b.at - a.at).flatMap(listOf);
    const once = copies.filter((copy, i) => copies.findIndex((other) => other.text === copy.text) === i);
    return once.reduceRight<StashedSource | null>((before, copy) => ({ ...copy, before: before ?? undefined }), null);
  } catch {
    return null;
  }
}

export function withoutText(copy: StashedSource | null | undefined, text: string): StashedSource | undefined {
  if (!copy) return undefined;
  const before = withoutText(copy.before, text);
  return copy.text === text ? before : { ...copy, before };
}

/** One editor takes over what every editor kept of the file. Without the room for that, all of it stays where it is. */
export function adoptStash(owner: StashOwner, path: string, editorId: string, copy: StashedSource | undefined): void {
  try {
    const own = keyFor(owner, path, editorId);
    const doomed = keysOf(owner, path).filter((key) => !copy || key !== own);
    if (copy) localStorage.setItem(own, JSON.stringify(newestOf(copy, MOST_BEFORE + 1)));
    for (const key of doomed) localStorage.removeItem(key);
  } catch {
    /* best-effort */
  }
}

export function clearStash(owner: StashOwner, path: string, editorId: string): void {
  try {
    localStorage.removeItem(keyFor(owner, path, editorId));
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

interface StashedNote {
  title: string;
  pages: NotePage[];
  at: number;
}

export interface NoteCopy extends StashedNote {
  key: IDBValidKey;
}

function noteKey(owner: NoteStashOwner, editorId: string): [string, string, string, string] {
  return [owner.accountId, owner.profileId, owner.noteId, editorId];
}

function allCopiesOf(owner: NoteStashOwner): IDBKeyRange {
  const note = [owner.accountId, owner.profileId, owner.noteId];
  return IDBKeyRange.bound(note, [...note, []]);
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

export function noteCopy(
  owner: NoteStashOwner,
  editorId: string,
  draft: { title: string; pages: NotePage[] },
): NoteCopy {
  return { key: noteKey(owner, editorId), title: draft.title, pages: draft.pages, at: Date.now() };
}

function deleteUnlessChanged(store: IDBObjectStore, copy: NoteCopy): void {
  const req = store.get(copy.key);
  req.onsuccess = () => {
    if ((req.result as Partial<StashedNote> | undefined)?.at === copy.at) store.delete(copy.key);
  };
}

export function writeNoteStash({ key, ...record }: NoteCopy): Promise<boolean> {
  return inNotesStore("readwrite", (store) => {
    store.put(record, key);
    store.transaction.commit();
  }).then(
    () => true,
    () => false,
  );
}

function toCopy(key: IDBValidKey, value: unknown): NoteCopy | null {
  const raw = value as Partial<StashedNote> | undefined;
  if (!raw || typeof raw.title !== "string" || typeof raw.at !== "number") return null;
  const pages = notePageSchema.array().safeParse(raw.pages);
  return pages.success ? { key, title: raw.title, pages: pages.data, at: raw.at } : null;
}

export async function readOtherNoteStashes(owner: NoteStashOwner, editorId: string): Promise<NoteCopy[]> {
  const copies: NoteCopy[] = [];
  try {
    await inNotesStore("readonly", (store) => {
      const cursorReq = store.openCursor(allCopiesOf(owner));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const writer = Array.isArray(cursor.key) ? cursor.key[3] : undefined;
        const copy = writer === editorId ? null : toCopy(cursor.key, cursor.value);
        if (copy) copies.push(copy);
        cursor.continue();
      };
    });
  } catch {
    return [];
  }
  return copies.sort((a, b) => b.at - a.at);
}

export function clearNoteStash(owner: NoteStashOwner, editorId: string): Promise<void> {
  return inNotesStore("readwrite", (store) => {
    store.delete(noteKey(owner, editorId));
    store.transaction.commit();
  }).then(
    () => undefined,
    () => undefined,
  );
}

export function discardNoteStash(copy: NoteCopy): Promise<void> {
  return inNotesStore("readwrite", (store) => deleteUnlessChanged(store, copy)).then(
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
