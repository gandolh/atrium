import type { FileType, LibraryBook } from "@ebook-reader/shared";

const DB_NAME = "ebook-reader:offline";
const DB_VERSION = 5;
const BOOKS_STORE = "books";
const FILES_STORE = "files";
const LEGACY_PROGRESS_STORE = "progress";
const PROFILE_PROGRESS_STORE = "profile-progress";
const PROGRESS_BOOK_INDEX = "id";

const PROGRESS_KEY_SEP = ":";
const DEVICE_PROFILE_KEY = "~device";
// The record of this browser itself, among the places: it goes when they go, and it needs no new store, so no upgrade
// of the database that a tab from before could hold up. No place has this key: each has a book after the separator.
const THIS_BROWSER_KEY = "~this-browser";

function progressKey(bookId: string, profileId: string | null): string {
  return `${profileId ?? DEVICE_PROFILE_KEY}${PROGRESS_KEY_SEP}${bookId}`;
}

// A page of a version that the downloaded copy isn't any more. It stands beside the place of the copy, which is the
// other version's, and only sending it reads it. No id has the separator in it.
function asideKeyOf(bookId: string, profileId: string | null, versionId: string): string {
  return `${progressKey(bookId, profileId)}${PROGRESS_KEY_SEP}${versionId}`;
}

export interface LocalProgress {
  progress: number;
  locator: string | null;
  updatedAt: number;
  profileId: string | null;
  versionId?: string | null;
}

interface StoredProgress extends LocalProgress {
  key: string;
  id: string;
  syncedAt: number;
  /** Which page turn of this browser it is. None for a place that came from the server, or from before the count. */
  turn?: number;
}

/**
 * Which page turn of which browser a page is. The server orders the pages of one browser by `turn`, so the page turned
 * last wins when its write arrives first.
 */
export interface PageTurn {
  device: string;
  turn: number;
}

/** The browser's id, made once, and the highest count it has given out or holds back, in whichever book. */
interface StoredBrowser extends PageTurn {
  key: typeof THIS_BROWSER_KEY;
}

// Leaving, hiding and closing can each send a page, for a few books at most.
const HELD_BACK = 8;

/** Counts that no other page gets, from the lowest to the highest that is left. */
interface HeldBack {
  device: string;
  from: number;
  to: number;
}

// The counts that the last transaction of this tab held back, once that transaction is through: the browser's record
// has them as used by then. No write carries a count that this browser could give out again, also when the page is torn
// down before it has kept anything.
let heldBack: HeldBack | null = null;

async function browserIn(places: IDBObjectStore): Promise<StoredBrowser | undefined> {
  return (await reqDone(places.get(THIS_BROWSER_KEY))) as StoredBrowser | undefined;
}

function newDeviceId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The count for a page that can't wait until it is kept, the one written on the way out of the reader: the lowest that
 * is held back, handed out once. Null when none is left, and the write then goes without a count.
 */
export function pageTurnAhead(): PageTurn | null {
  if (heldBack === null || heldBack.from > heldBack.to) return null;
  const { device, from: turn } = heldBack;
  heldBack = { ...heldBack, from: turn + 1 };
  return { device, turn };
}

/** The browser's record has the eight counts after `used` as used from here on. */
async function holdBackAfter(places: IDBObjectStore, device: string, used: number): Promise<HeldBack> {
  const to = used + HELD_BACK;
  await reqDone(places.put({ key: THIS_BROWSER_KEY, device, turn: to } satisfies StoredBrowser));
  return { device, from: used + 1, to };
}

// The count goes up in the transaction that keeps the page, so two tabs never give out the same one. It is the
// browser's, not the place's: a record that the server's place replaces has none, and a count that started again there
// would be below the one the server holds for this browser. The page takes the count after the highest in the record,
// and the eight after that are held back for writes on the way out. They replace what is left of the ones before, and
// are higher. The server only asks which count is higher, so a gap costs nothing. A page that went already (`ahead`)
// keeps the count it went with.
async function countPageTurn(
  places: IDBObjectStore,
  ahead: PageTurn | null,
): Promise<{ pageTurn: PageTurn; held: HeldBack }> {
  const browser = await browserIn(places);
  const device = browser?.device ?? newDeviceId();
  const highest = browser?.turn ?? 0;
  const turn = ahead?.device === device ? ahead.turn : highest + 1;
  return { pageTurn: { device, turn }, held: await holdBackAfter(places, device, Math.max(highest, turn)) };
}

function pageTurnOf(record: StoredProgress, browser: StoredBrowser | undefined): PageTurn | null {
  return browser && record.turn !== undefined ? { device: browser.device, turn: record.turn } : null;
}

export interface OfflineBookRecord {
  id: string;
  blob: Blob;
  fileName: string;
  mime: string;
  format: FileType;
  book: LibraryBook;
  savedAt: number;
  snapshotAt: number;
  /** Of a document. A copy from before 2026-12-23 doesn't say. */
  versionId?: string | null;
}

export type OfflineBookSummary = Omit<OfflineBookRecord, "blob">;

type StoredBookMeta = OfflineBookSummary;
interface StoredFile {
  id: string;
  blob: Blob;
}

function neutralizeSnapshot(book: LibraryBook): LibraryBook {
  return { ...book, progress: 0, locator: null };
}

export interface StorageEstimate {
  usage: number;
  quota: number;
}

export function isOfflineSupported(): boolean {
  return typeof indexedDB !== "undefined";
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!isOfflineSupported()) {
    return Promise.reject(new Error("IndexedDB unavailable"));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const upgradeTx = req.transaction;
      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        db.createObjectStore(BOOKS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(PROFILE_PROGRESS_STORE)) {
        const profileProgress = db.createObjectStore(PROFILE_PROGRESS_STORE, { keyPath: "key" });
        profileProgress.createIndex(PROGRESS_BOOK_INDEX, "id", { unique: false });
        if (event.oldVersion >= 1 && upgradeTx && db.objectStoreNames.contains(LEGACY_PROGRESS_STORE)) {
          const legacy = upgradeTx.objectStore(LEGACY_PROGRESS_STORE);
          const cursorReq = legacy.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) return;
            const row = cursor.value as Partial<StoredProgress> & {
              id: string;
              fraction?: number;
            };
            const profileId = row.profileId ?? null;
            profileProgress.put({
              key: progressKey(row.id, profileId),
              id: row.id,
              profileId,
              progress: row.fraction ?? 0,
              locator: row.locator ?? null,
              updatedAt: row.updatedAt ?? 0,
              syncedAt: row.syncedAt ?? 0,
            } satisfies StoredProgress);
            cursor.continue();
          };
        }
      }
      if (event.oldVersion >= 4 && upgradeTx && db.objectStoreNames.contains(PROFILE_PROGRESS_STORE)) {
        const progressStore = upgradeTx.objectStore(PROFILE_PROGRESS_STORE);
        const cursorReq = progressStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const row = cursor.value as StoredProgress & { fraction?: number };
          if ("fraction" in row) {
            const { fraction: legacyFraction, ...rest } = row;
            cursor.update({
              ...rest,
              progress: rest.progress ?? legacyFraction ?? 0,
            } satisfies StoredProgress);
          }
          cursor.continue();
        };
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        const files = db.createObjectStore(FILES_STORE, { keyPath: "id" });
        if (event.oldVersion >= 1 && upgradeTx) {
          const books = upgradeTx.objectStore(BOOKS_STORE);
          const cursorReq = books.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) return;
            const legacy = cursor.value as StoredBookMeta & { blob?: Blob };
            if (legacy.blob) {
              files.put({ id: legacy.id, blob: legacy.blob } satisfies StoredFile);
              const { blob: _blob, ...meta } = legacy;
              cursor.update(meta);
            }
            cursor.continue();
          };
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open offline DB"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

async function tx<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  fn: (getStore: (name: string) => IDBObjectStore) => T | Promise<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    let result: T;
    let settled = false;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error ?? new Error("Offline tx failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Offline tx aborted"));
    Promise.resolve(fn((name) => transaction.objectStore(name)))
      .then((value) => {
        result = value;
        settled = true;
      })
      .catch((err) => {
        if (!settled) transaction.abort();
        reject(err);
      });
  });
}

function reqDone<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline request failed"));
  });
}

export async function putOfflineBook(book: LibraryBook, file: File, versionId: string | null): Promise<void> {
  const now = Date.now();
  await tx([BOOKS_STORE, FILES_STORE], "readwrite", async (getStore) => {
    const books = getStore(BOOKS_STORE);
    const files = getStore(FILES_STORE);
    const existing = (await reqDone(books.get(book.id))) as StoredBookMeta | undefined;
    const meta: StoredBookMeta = {
      id: book.id,
      fileName: file.name,
      mime: file.type,
      format: book.format,
      book: neutralizeSnapshot(book),
      savedAt: existing?.savedAt ?? now,
      snapshotAt: now,
      versionId,
    };
    await reqDone(books.put(meta));
    await reqDone(files.put({ id: book.id, blob: file } satisfies StoredFile));
  });
}

/**
 * The copy becomes another version, and `place` is this reader's place in it, unless `isKept` says that the one here
 * stays. Does nothing for a document that isn't downloaded, or no longer is.
 */
export async function replaceOfflineFile(
  id: string,
  file: File,
  versionId: string | null,
  place: LocalProgress,
  isKept: (here: PlaceHere) => boolean,
): Promise<void> {
  await tx([BOOKS_STORE, FILES_STORE, PROFILE_PROGRESS_STORE], "readwrite", async (getStore) => {
    const books = getStore(BOOKS_STORE);
    const existing = (await reqDone(books.get(id))) as StoredBookMeta | undefined;
    if (!existing) return;
    const meta: StoredBookMeta = { ...existing, fileName: file.name, mime: file.type, versionId };
    await reqDone(books.put(meta));
    await reqDone(getStore(FILES_STORE).put({ id, blob: file } satisfies StoredFile));
    const places = getStore(PROFILE_PROGRESS_STORE);
    const here = await placeIn(places, id, place.profileId);
    if (here && isKept(here)) return;
    const key = progressKey(id, place.profileId);
    await reqDone(places.put({ ...place, key, id, syncedAt: place.updatedAt } satisfies StoredProgress));
  });
}

/** Says which version the copy is, and with it the places that were read in it and not sent yet. */
export async function nameOfflineCopy(id: string, versionId: string): Promise<void> {
  await tx([BOOKS_STORE, PROFILE_PROGRESS_STORE], "readwrite", async (getStore) => {
    const books = getStore(BOOKS_STORE);
    const existing = (await reqDone(books.get(id))) as StoredBookMeta | undefined;
    if (!existing || existing.versionId) return;
    await reqDone(books.put({ ...existing, versionId } satisfies StoredBookMeta));
    const places = getStore(PROFILE_PROGRESS_STORE);
    const rows = (await reqDone(places.index(PROGRESS_BOOK_INDEX).getAll(id))) as StoredProgress[];
    for (const row of rows) {
      if (row.versionId || row.updatedAt <= row.syncedAt) continue;
      await reqDone(places.put({ ...row, versionId } satisfies StoredProgress));
    }
  });
}

export async function getOfflineBook(id: string): Promise<OfflineBookRecord | null> {
  if (!isOfflineSupported()) return null;
  try {
    return await tx([BOOKS_STORE, FILES_STORE], "readonly", async (getStore) => {
      const meta = (await reqDone(getStore(BOOKS_STORE).get(id))) as StoredBookMeta | undefined;
      if (!meta) return null;
      const file = (await reqDone(getStore(FILES_STORE).get(id))) as StoredFile | undefined;
      if (!file) return null;
      return { ...meta, book: neutralizeSnapshot(meta.book), blob: file.blob };
    });
  } catch {
    return null;
  }
}

export function offlineRecordToFile(record: OfflineBookRecord): File {
  return new File([record.blob], record.fileName, { type: record.mime });
}

export async function hasOfflineBook(id: string): Promise<boolean> {
  if (!isOfflineSupported()) return false;
  try {
    return await tx(BOOKS_STORE, "readonly", async (getStore) => {
      const store = getStore(BOOKS_STORE);
      const key = await reqDone(store.getKey(id));
      return key !== undefined;
    });
  } catch {
    return false;
  }
}

function deleteAllProgressForBook(store: IDBObjectStore, id: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cursorReq = store.index(PROGRESS_BOOK_INDEX).openCursor(IDBKeyRange.only(id));
    cursorReq.onerror = () => reject(cursorReq.error);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) {
        resolve();
        return;
      }
      cursor.delete();
      cursor.continue();
    };
  });
}

export async function deleteOfflineBook(id: string): Promise<void> {
  await tx([BOOKS_STORE, FILES_STORE, PROFILE_PROGRESS_STORE], "readwrite", async (getStore) => {
    const progressDone = deleteAllProgressForBook(getStore(PROFILE_PROGRESS_STORE), id);
    const books = getStore(BOOKS_STORE).delete(id);
    const files = getStore(FILES_STORE).delete(id);
    await reqDone(books);
    await reqDone(files);
    await progressDone;
  });
}

export async function listOfflineBooks(profileId: string | null): Promise<OfflineBookSummary[]> {
  if (!isOfflineSupported()) return [];
  try {
    return await tx([BOOKS_STORE, PROFILE_PROGRESS_STORE], "readonly", async (getStore) => {
      const all = (await reqDone(getStore(BOOKS_STORE).getAll())) as StoredBookMeta[];
      const rows = (await reqDone(getStore(PROFILE_PROGRESS_STORE).getAll())) as StoredProgress[];
      const byKey = new Map(rows.map((r) => [r.key, r]));
      return all
        .slice()
        .sort((a, b) => b.savedAt - a.savedAt)
        .map((meta) => {
          const own = byKey.get(progressKey(meta.id, profileId));
          const local = own ?? (profileId ? byKey.get(progressKey(meta.id, null)) : undefined);
          return {
            ...meta,
            book: {
              ...neutralizeSnapshot(meta.book),
              progress: local?.progress ?? 0,
              locator: local?.locator ?? null,
            },
          };
        });
    });
  } catch {
    return [];
  }
}

/**
 * Takes the details and the places of a list that has just come. The places are written after the details, and `keptList`
 * is asked for that list then: a page may have been sent in between, and its answer has put its place here and its row
 * into the kept list. So a place is written only for a book whose row is still the one that came, and for none when the
 * list is gone.
 */
export async function refreshOfflineSnapshots(
  books: LibraryBook[],
  profileId: string | null,
  keptList: () => LibraryBook[] | undefined,
): Promise<void> {
  if (!isOfflineSupported() || books.length === 0) return;
  const byId = new Map(books.map((b) => [b.id, b]));
  const downloaded: string[] = [];
  try {
    await tx(BOOKS_STORE, "readwrite", async (getStore) => {
      const store = getStore(BOOKS_STORE);
      const now = Date.now();
      await new Promise<void>((resolve, reject) => {
        const cursorReq = store.openCursor();
        cursorReq.onerror = () => reject(cursorReq.error);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }
          const record = cursor.value as StoredBookMeta;
          const fresh = byId.get(record.id);
          if (fresh) {
            downloaded.push(record.id);
            cursor.update({
              ...record,
              book: neutralizeSnapshot(fresh),
              snapshotAt: now,
            } satisfies StoredBookMeta);
          }
          cursor.continue();
        };
      });
    });
  } catch {
    // Snapshot refresh is best-effort; a stale title never blocks reading.
  }
  if (downloaded.length === 0) return;
  try {
    await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
      // Asked in the tick in which the transaction is made. An answer whose row isn't in the list by then marks its page
      // in a later one, so the page is still to be sent here.
      const kept = new Set(keptList());
      const store = getStore(PROFILE_PROGRESS_STORE);
      const now = Date.now();
      for (const id of downloaded) {
        const fresh = byId.get(id);
        if (!fresh || !kept.has(fresh)) continue;
        const key = progressKey(id, profileId);
        const existing = (await reqDone(store.get(key))) as StoredProgress | undefined;
        if (existing && existing.updatedAt > existing.syncedAt) continue;
        const { locator } = fresh;
        if (!existing && locator === null && fresh.progress <= 0) continue;
        // A new version was published. The copy here is still the one before, and so is the page in it.
        if (existing?.versionId && locator === null) continue;
        if (existing && existing.locator === locator && Math.abs(existing.progress - fresh.progress) < 1e-4) {
          continue;
        }
        await reqDone(
          store.put({
            key,
            id,
            profileId,
            progress: fresh.progress,
            locator,
            updatedAt: now,
            syncedAt: now,
          } satisfies StoredProgress),
        );
      }
    });
  } catch {
    // Best-effort as above.
  }
}

/** `pending` is a page that is still to be sent, and `pageTurn` is what it goes with. */
export type PlaceHere = LocalProgress & { pending: boolean; pageTurn: PageTurn | null };

async function placeIn(store: IDBObjectStore, id: string, profileId: string | null): Promise<PlaceHere | null> {
  let record = (await reqDone(store.get(progressKey(id, profileId)))) as StoredProgress | undefined;
  if (!record && profileId) {
    record = (await reqDone(store.get(progressKey(id, null)))) as StoredProgress | undefined;
  }
  const browser = await browserIn(store);
  if (!record) return null;
  return {
    progress: record.progress,
    locator: record.locator,
    updatedAt: record.updatedAt,
    profileId: record.profileId ?? null,
    versionId: record.versionId ?? null,
    pending: record.updatedAt > record.syncedAt,
    pageTurn: pageTurnOf(record, browser),
  };
}

export async function getLocalProgress(id: string, profileId: string | null): Promise<PlaceHere | null> {
  if (!isOfflineSupported()) return null;
  try {
    return await tx(PROFILE_PROGRESS_STORE, "readonly", (getStore) =>
      placeIn(getStore(PROFILE_PROGRESS_STORE), id, profileId),
    );
  } catch {
    return null;
  }
}

/** `asideKey` is the key of a page that is kept beside the copy's place, and null for one that is the place. */
interface KeptPage {
  isKept: boolean;
  pageTurn: PageTurn | null;
  asideKey: string | null;
}

/**
 * Resolves to whether the page is kept, and to which page turn of this browser it is: none when the browser can't keep
 * a count. With `onlyForItsCopy` the page doesn't become the place here when the downloaded copy is another version by
 * now: the place is that one's, and the next opening without a network needs it. The page is kept beside it then, or
 * not at all when nobody knows its version. `ahead` is the count the page went with already.
 */
export async function putLocalProgress(
  id: string,
  record: LocalProgress,
  { onlyForItsCopy = false, ahead = null as PageTurn | null } = {},
): Promise<KeptPage> {
  if (!isOfflineSupported()) return { isKept: false, pageTurn: null, asideKey: null };
  try {
    const { held, ...kept } = await tx([BOOKS_STORE, PROFILE_PROGRESS_STORE], "readwrite", async (getStore) => {
      const store = getStore(PROFILE_PROGRESS_STORE);
      const { pageTurn, held } = await countPageTurn(store, ahead);
      let asideKey: string | null = null;
      if (onlyForItsCopy) {
        const copy = (await reqDone(getStore(BOOKS_STORE).get(id))) as StoredBookMeta | undefined;
        if (copy?.versionId && copy.versionId !== record.versionId) {
          if (!record.versionId) return { isKept: false, pageTurn, asideKey, held };
          asideKey = asideKeyOf(id, record.profileId, record.versionId);
        }
      }
      const key = asideKey ?? progressKey(id, record.profileId);
      const existing = (await reqDone(store.get(key))) as StoredProgress | undefined;
      await reqDone(
        store.put({
          key,
          id,
          progress: record.progress,
          locator: record.locator,
          updatedAt: record.updatedAt,
          profileId: record.profileId,
          versionId: record.versionId ?? null,
          // The clock may have been set back since the last page that was sent. This one is still to be sent.
          syncedAt: Math.min(existing?.syncedAt ?? 0, record.updatedAt - 1),
          turn: pageTurn.turn,
        } satisfies StoredProgress),
      );
      return { isKept: true, pageTurn, asideKey, held };
    });
    // The transaction is through, so the browser's record has those counts as used.
    heldBack = held;
    return kept;
  } catch {
    return { isKept: false, pageTurn: null, asideKey: null };
  }
}

/**
 * The count for a page to be sent once more, after the server refused it for its count: the server has a higher one of
 * this browser, whose data was put back from an older copy, or whose other tab was ahead. Null when the page isn't the
 * later one: another was turned here since, or this one was read before the server's.
 */
export async function countOnFrom(
  { id, profileId, locator, updatedAt, asideKey }: LocalProgress & { id: string; asideKey: string | null },
  sent: PageTurn,
  onServer: { turn: number; lastReadAt: string | null },
): Promise<PageTurn | null> {
  if (onServer.lastReadAt === null || updatedAt <= Date.parse(onServer.lastReadAt)) return null;
  try {
    const { pageTurn, held } = await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
      const none = { pageTurn: null, held: null };
      const places = getStore(PROFILE_PROGRESS_STORE);
      const browser = await browserIn(places);
      const kept = (await reqDone(places.get(asideKey ?? progressKey(id, profileId)))) as StoredProgress | undefined;
      if (kept?.turn === undefined || browser?.device !== sent.device) return none;
      if (asideKey !== null) {
        // The copy may have been read on after this page. Both times are from this browser's clock, and the server's may
        // be behind it.
        const place = (await reqDone(places.get(progressKey(id, profileId)))) as StoredProgress | undefined;
        if (place?.turn !== undefined && place.updatedAt > updatedAt) return none;
      }
      const { device } = browser;
      // The same page went twice, and the other one's answer was here first: it has its new count already.
      const hasNewCount = kept.turn > onServer.turn && kept.updatedAt === updatedAt && kept.locator === locator;
      if (hasNewCount) return { pageTurn: { device, turn: kept.turn }, held: null };
      if (kept.turn !== sent.turn) return none;
      const turn = Math.max(browser.turn, onServer.turn) + 1;
      await reqDone(places.put({ ...kept, turn } satisfies StoredProgress));
      return { pageTurn: { device, turn }, held: await holdBackAfter(places, device, turn) };
    });
    // The counts that this tab held back before are below the server's.
    if (held) heldBack = held;
    return pageTurn;
  } catch {
    return null;
  }
}

/**
 * Keeps the server's place, unless a page that was read here is still to be sent, or was read since the server was asked:
 * `before` is the place that was here then.
 */
export async function putServerPlace(id: string, place: LocalProgress, before: PlaceHere | null): Promise<void> {
  await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
    const store = getStore(PROFILE_PROGRESS_STORE);
    const key = progressKey(id, place.profileId);
    const existing = (await reqDone(store.get(key))) as StoredProgress | undefined;
    if (existing && (existing.updatedAt > existing.syncedAt || existing.updatedAt !== before?.updatedAt)) return;
    await reqDone(store.put({ ...place, key, id, syncedAt: place.updatedAt } satisfies StoredProgress));
  });
}

/**
 * `updatedAt` and `pageTurn` are those of the page that was answered. When the place here is from another page turn by
 * now, nothing changes: that one is still to be sent, also when the phone's clock was set back between the two. Where
 * either has no count, the times decide.
 */
export async function markLocalProgressSynced(
  id: string,
  profileId: string | null,
  updatedAt: number,
  pageTurn: PageTurn | null,
  onServer?: Pick<LibraryBook, "progress" | "locator">,
): Promise<void> {
  if (!isOfflineSupported()) return;
  try {
    await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
      const store = getStore(PROFILE_PROGRESS_STORE);
      const key = progressKey(id, profileId);
      const existing = (await reqDone(store.get(key))) as StoredProgress | undefined;
      if (!existing) return;
      if (existing.turn !== undefined && pageTurn !== null && existing.turn !== pageTurn.turn) return;
      const syncedAt = Math.max(existing.syncedAt, updatedAt);
      // The same page may have gone twice. Its second answer can be the earlier one, from before a page turned elsewhere
      // arrived, so the server's place is taken only while the page is still to be sent.
      const isFirstAnswer = existing.updatedAt === updatedAt && existing.updatedAt > existing.syncedAt;
      const { progress, locator } = (isFirstAnswer && onServer) || existing;
      // The server may have kept a later place, in whichever version that was.
      const versionId = locator === existing.locator ? existing.versionId : null;
      await reqDone(store.put({ ...existing, progress, locator, versionId, syncedAt } satisfies StoredProgress));
    });
  } catch {
    /* best-effort */
  }
}

/** A place that is still to be sent, or a page beside the copy's place, with its key then. */
export interface PendingPlace extends LocalProgress {
  id: string;
  pageTurn: PageTurn | null;
  asideKey: string | null;
}

export async function listPendingProgress(): Promise<PendingPlace[]> {
  if (!isOfflineSupported()) return [];
  try {
    return await tx(PROFILE_PROGRESS_STORE, "readonly", async (getStore) => {
      const store = getStore(PROFILE_PROGRESS_STORE);
      const all = (await reqDone(store.getAll())) as StoredProgress[];
      const browser = await browserIn(store);
      return all
        .filter((r) => r.updatedAt > r.syncedAt)
        .map((r) => ({
          id: r.id,
          progress: r.progress,
          locator: r.locator,
          updatedAt: r.updatedAt,
          profileId: r.profileId ?? null,
          versionId: r.versionId ?? null,
          pageTurn: pageTurnOf(r, browser),
          asideKey: r.key === progressKey(r.id, r.profileId ?? null) ? null : r.key,
        }));
    });
  } catch {
    return [];
  }
}

/**
 * For a page beside the copy's place that was answered, or that counts no more. One that was turned since has another
 * count, and stays.
 */
export async function deleteAside(asideKey: string, pageTurn: PageTurn | null): Promise<void> {
  try {
    await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
      const store = getStore(PROFILE_PROGRESS_STORE);
      const kept = (await reqDone(store.get(asideKey))) as StoredProgress | undefined;
      if (kept && kept.turn === pageTurn?.turn) await reqDone(store.delete(asideKey));
    });
  } catch {
    /* It is sent again, and the server has it already. */
  }
}

export async function deleteLocalProgress(id: string, profileId: string | null): Promise<void> {
  if (!isOfflineSupported()) return;
  try {
    await tx(PROFILE_PROGRESS_STORE, "readwrite", async (getStore) => {
      await reqDone(getStore(PROFILE_PROGRESS_STORE).delete(progressKey(id, profileId)));
    });
  } catch {
    /* best-effort */
  }
}

export async function getStorageEstimate(): Promise<StorageEstimate | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
    const { usage, quota } = await navigator.storage.estimate();
    return { usage: usage ?? 0, quota: quota ?? 0 };
  } catch {
    return null;
  }
}
