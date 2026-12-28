import type { Page } from "@playwright/test";

import { it, pageField, type Book, type Devices } from "./devices";
import { expect, test } from "./fixtures";

// The paths that `.claude/skills/verify-reading-place` finds, in the browser and against a running server. Each test
// does the steps. Where the code breaks a rule, `test.fail()` stands right before it: that test turns red on the day
// its rule holds, and the mark comes off then.

test.describe.configure({ timeout: 90_000 });

// In a new browser the opening takes the first count, and the eight after it are held back for pages that are left by.
const FIRST_PAGE_TURN = 1 + 8 + 1;

interface PlaceHere {
  locator: string | null;
  isSent: boolean;
}

interface RecordHere {
  id: string;
  locator: string | null;
  updatedAt: number;
  syncedAt: number;
  turn?: number;
}

/** The place of that book as the browser keeps it, with the count of the page turn it is from. */
async function recordHere(phone: Page, book: Book): Promise<RecordHere | null> {
  return phone.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ebook-reader:offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<RecordHere[]>((resolve) => {
      const request = db.transaction("profile-progress").objectStore("profile-progress").getAll();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return rows.find((kept) => kept.id === id) ?? null;
  }, book.id);
}

async function placeHere(phone: Page, book: Book): Promise<PlaceHere | null> {
  const row = await recordHere(phone, book);
  return row ? { locator: row.locator, isSent: row.updatedAt <= row.syncedAt } : null;
}

/**
 * From here on this page keeps no place: every write of one fails, as when the page is torn down before the
 * transaction is through. Until the page is loaded again.
 */
async function losePlaceWrites(phone: Page): Promise<void> {
  await phone.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (this.name === "profile-progress") throw new DOMException("the page is going away", "InvalidStateError");
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
  });
}

/** The page goes away, as the reader hears of it. The reader stays on the screen, so nothing else sends its page. */
async function goAway(phone: Page): Promise<void> {
  await phone.evaluate(() => window.dispatchEvent(new Event("pagehide")));
}

function isWriteOf(locator: string, body: string | null): boolean {
  return (JSON.parse(body ?? "{}") as { locator?: string }).locator === locator;
}

interface Sent {
  locator?: string;
  device?: string;
  turn?: number;
}

/** Every place the phone has sent so far, with the id and the count it went with. */
function sentBy(devices: Devices): Sent[] {
  return devices.writes.map((body) => JSON.parse(body || "{}") as Sent);
}

const PLACE_WRITES = "**/atrium-api/library/*/progress";
const LISTS = /\/atrium-api\/library\?sort=/;
const LISTS_BY_DATE = /\/atrium-api\/library\?sort=recent/;
const LISTS_BY_TITLE = /\/atrium-api\/library\?sort=title/;

/** An opening that took the server's word writes that place once, a moment later. Resolves when it is answered. */
function nextWriteAnswered(phone: Page): Promise<unknown> {
  return phone.waitForResponse(
    (answer) => answer.request().method() === "PATCH" && new URL(answer.url()).pathname.endsWith("/progress"),
  );
}

/**
 * Each answer from that address is the one the server gives when it is asked, and stays on its way until `letGo`. With
 * `howMany`, only the first ones are held. What is asked after `letGo` goes as if nothing held it.
 */
async function holdAnswers(
  phone: Page,
  address: string | RegExp,
  howMany = Infinity,
): Promise<{ held: () => number; letGo: () => void }> {
  let asked = 0;
  let held = 0;
  let isOver = false;
  let open = () => undefined as void;
  const isLetGo = new Promise<void>((resolve) => (open = resolve));
  await phone.route(address, async (route) => {
    asked += 1;
    if (isOver || asked > howMany) return route.fallback();
    const response = await route.fetch();
    held += 1;
    await isLetGo;
    await route.fulfill({ response });
  });
  const letGo = () => {
    isOver = true;
    open();
  };
  return { held: () => held, letGo };
}

/**
 * How often this page opened its places for writing. Taking an answer does, and so does a list that is handed over, so a
 * count that went up says that one of them is done or comes before the next look at the places. Until the page is loaded
 * again.
 */
async function countPlaceWrites(phone: Page): Promise<() => Promise<number>> {
  await phone.evaluate(() => {
    const counted = window as unknown as { placeWrites?: number };
    if (counted.placeWrites !== undefined) return;
    counted.placeWrites = 0;
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const names = typeof stores === "string" ? [stores] : Array.from(stores);
      if (mode === "readwrite" && names.includes("profile-progress"))
        counted.placeWrites = (counted.placeWrites ?? 0) + 1;
      return transaction.call(this, stores, mode, options);
    };
  });
  return () => phone.evaluate(() => (window as unknown as { placeWrites: number }).placeWrites);
}

/**
 * Every write of the copies' details waits until `letGo`, as behind another tab that writes them, and `waiting` says how
 * many do. In a private window, which these specs run in, the browser lets the writes of the places wait as well, though
 * those are another store. Until the page is loaded again.
 */
async function holdCopyWrites(phone: Page): Promise<{ waiting: () => Promise<number>; letGo: () => Promise<void> }> {
  await phone.evaluate(async () => {
    const hold = { waiting: 0, isOver: false };
    (window as unknown as { copyWrites: typeof hold }).copyWrites = hold;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ebook-reader:offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const store = db.transaction("books", "readwrite").objectStore("books");
    // A transaction is over once nothing is asked of it, so this one asks until it is let go.
    await new Promise<void>((isHeld) => {
      const ask = () => {
        store.count().onsuccess = () => {
          isHeld();
          if (hold.isOver) db.close();
          else ask();
        };
      };
      ask();
    });
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const names = typeof stores === "string" ? [stores] : Array.from(stores);
      if (mode === "readwrite" && names.includes("books")) hold.waiting += 1;
      return transaction.call(this, stores, mode, options);
    };
  });
  const held = () =>
    phone.evaluate(() => (window as unknown as { copyWrites: { waiting: number } }).copyWrites.waiting);
  const letGo = () =>
    phone.evaluate(() => {
      (window as unknown as { copyWrites: { isOver: boolean } }).copyWrites.isOver = true;
    });
  return { waiting: held, letGo };
}

/** The next write of a place stays on its way until it is let go. Every later one goes at once. */
async function holdNextWrite(phone: Page): Promise<{ letGo: () => void }> {
  let writes = 0;
  let letGo = () => undefined as void;
  const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
  await phone.route("**/atrium-api/library/*/progress", async (route) => {
    writes += 1;
    if (writes === 1) await isLetGo;
    await route.fallback();
  });
  return { letGo };
}

/** The first writes of a place stay on their way, each until its turn is let go, in the order they were sent. */
async function holdWrites(phone: Page, howMany: number): Promise<{ books: () => string[]; letNextGo: () => void }> {
  const waiting: { book: string; go: () => void }[] = [];
  let gone = 0;
  await phone.route(PLACE_WRITES, async (route) => {
    if (waiting.length < howMany) {
      const book = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
      await new Promise<void>((go) => waiting.push({ book, go }));
    }
    await route.fallback();
  });
  return { books: () => waiting.map((write) => write.book), letNextGo: () => waiting[gone++]?.go() };
}

test.describe("the place of a book that was read with a network", () => {
  it("is still the page that was sent after Home drew the list it kept", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    // No list arrives from here on, so the one Home kept is from before, but for the row of the page that is sent.
    await holdAnswers(phone, LISTS);
    expect(await devices.turnPages(2)).toBe("3");
    await expect
      .poll(() => placeHere(phone, book), "page 3 is sent and marked as sent")
      .toEqual({
        locator: "3",
        isSent: true,
      });
    expect(await devices.placeOnServer(book)).toBe("3");

    devices.libraryNetwork("refuses");
    await devices.backToHome(book);
    await devices.openFromHome(book);

    expect(await devices.settledPage(), "without a network the book opens where it was read last").toBe("3");
  });

  it("is the page turned last when its write arrives before the one of the page before it", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    await devices.openFromHome(book);
    expect(await devices.settledPage(), "the write that every opening sends is gone").toBe("1");

    const earlier = await holdNextWrite(phone);
    expect(await devices.turnPages(1)).toBe("2");
    expect(await devices.turnPages(1)).toBe("3");
    await expect.poll(() => devices.placeOnServer(book), "the write of page 3 arrives first").toBe("3");
    await expect.poll(() => placeHere(phone, book)).toEqual({ locator: "3", isSent: true });

    const answered = phone.waitForResponse((answer) => isWriteOf("2", answer.request().postData()));
    earlier.letGo();
    await answered;
    expect(await placeHere(phone, book), "the phone holds page 3 as sent").toEqual({ locator: "3", isSent: true });

    expect(await devices.placeOnServer(book), "the server has the page that was turned last").toBe("3");
  });

  it("is the page turned last when the page goes away right after it and the write of the page before arrives later", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;

    const earlier = await holdNextWrite(phone);
    expect(await devices.turnPages(1)).toBe("2");
    // The page goes away right after page 3 is turned, before the reader would have sent it by itself: it is written on
    // the way out. The reader stays on the screen, so nothing else sends that page.
    await phone.keyboard.press("ArrowRight");
    await expect(pageField(phone)).toHaveValue("3");
    await phone.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect.poll(() => devices.placeOnServer(book), "the write of page 3 arrives first").toBe("3");

    const answered = phone.waitForResponse((answer) => isWriteOf("2", answer.request().postData()));
    earlier.letGo();
    await answered;
    expect(await devices.placeOnServer(book), "the server has the page that was turned last").toBe("3");
  });

  it("asks for no list when its pages are sent, and is what Home shows when it is drawn without a network", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    let lists = 0;
    phone.on("request", (request) => {
      if (LISTS.test(request.url())) lists += 1;
    });
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    await expect.poll(async () => (await placeHere(phone, book))?.isSent, "the place it opened at is sent").toBe(true);
    const before = lists;

    for (const page of ["2", "3", "4", "5", "6"]) {
      expect(await devices.turnPages(1)).toBe(page);
      await expect
        .poll(() => placeHere(phone, book), `page ${page} is sent and marked as sent`)
        .toEqual({ locator: page, isSent: true });
    }
    expect(lists, "five pages that were sent asked for no list").toBe(before);

    devices.libraryNetwork("refuses");
    await devices.backToHome(book);
    await expect(phone.locator('[style="width: 75%;"]').first(), "Home shows how far page 6 is").toBeVisible();
  });
});

test.describe("the next page turned in a browser that counts its page turns", () => {
  it("is taken after the server's list replaced the place here, though an earlier write of this phone arrived since", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    const earlier = await holdNextWrite(phone);
    expect(await devices.turnPages(1)).toBe("2");
    expect(await devices.turnPages(1)).toBe("3");
    await expect
      .poll(() => placeHere(phone, book), "page 3 is sent and marked as sent")
      .toEqual({ locator: "3", isSent: true });

    await devices.readElsewhere(book, "5");
    await devices.backToHome(book);
    await expect
      .poll(() => placeHere(phone, book), "the server's list puts the page that was read elsewhere here")
      .toEqual({ locator: "5", isSent: true });

    // The write of page 2 was on its way all along. Without a time it counts as read when it arrives, and the server's
    // place is this phone's again, from a page turn before the ones that the place here has forgotten.
    const answered = phone.waitForResponse((answer) => isWriteOf("2", answer.request().postData()));
    earlier.letGo();
    await answered;
    expect(await devices.placeOnServer(book)).toBe("2");

    await devices.openFromHome(book);
    const openedAt = Number(await devices.settledPage());
    const next = await devices.turnPages(1);
    expect(next).toBe(String(openedAt + 1));
    await expect.poll(() => devices.placeOnServer(book), "the server takes the page that is turned now").toBe(next);
    await expect.poll(() => placeHere(phone, book)).toEqual({ locator: next, isSent: true });
  });

  it("is taken after the book was saved for offline reading, which puts the server's place here", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    expect(await devices.turnPages(2)).toBe("3");
    await expect
      .poll(() => placeHere(phone, book), "page 3 is sent and marked as sent")
      .toEqual({ locator: "3", isSent: true });

    await devices.backToHome(book);
    await devices.saveForOffline(book);
    await devices.openFromHome(book);
    expect(await devices.settledPage()).toBe("3");
    expect(await devices.turnPages(1)).toBe("4");
    await expect.poll(() => devices.placeOnServer(book), "the server takes the page that is turned now").toBe("4");
  });

  it("is taken from a browser whose stored places were cleared: it has a new id and counts from one", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    expect(await devices.turnPages(1)).toBe("2");
    await expect.poll(() => devices.placeOnServer(book)).toBe("2");
    const before = sentBy(devices);
    const last = before.at(-1);
    expect(last?.device, "the id is made in the browser").toMatch(/^[0-9a-f]{32}$/);
    expect(last?.turn, "the opening and one page turn, with eight counts held back after each").toBe(FIRST_PAGE_TURN);

    // Another page of the same site clears them, once the app has let go of them.
    const elsewhere = new URL("/atrium-api/health", phone.url()).toString();
    await phone.goto("about:blank");
    const other = await phone.context().newPage();
    await other.goto(elsewhere);
    await other.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const cleared = indexedDB.deleteDatabase("ebook-reader:offline");
          cleared.onsuccess = () => resolve();
          cleared.onerror = () => reject(new Error("the stored places were not cleared"));
        }),
    );
    await other.close();

    await phone.goto("");
    await devices.openFromHome(book);
    expect(await devices.settledPage(), "the book opens where the server has it").toBe("2");
    expect(await devices.turnPages(1)).toBe("3");
    await expect.poll(() => devices.placeOnServer(book), "the server takes its first page turn").toBe("3");
    const [first] = sentBy(devices).slice(before.length);
    expect(first?.device).toMatch(/^[0-9a-f]{32}$/);
    expect(first?.device, "the id is a new one").not.toBe(last?.device);
    expect(first?.turn, "the count starts again").toBe(1);
  });
});

test.describe("a page written on the way out of the reader, in a browser that counts its page turns", () => {
  it("leaves the first page turn of a later visit to be taken, though the page that went away kept neither it nor its count", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    expect(await devices.turnPages(1)).toBe("2");
    await expect
      .poll(() => placeHere(phone, book), "page 2 is sent and marked as sent")
      .toEqual({ locator: "2", isSent: true });

    await losePlaceWrites(phone);
    await phone.keyboard.press("ArrowRight");
    await expect(pageField(phone)).toHaveValue("3");
    await goAway(phone);
    await expect.poll(() => devices.placeOnServer(book), "the write on the way out arrives").toBe("3");
    expect(sentBy(devices).at(-1), "it went with a count").toHaveProperty("turn");

    // A later visit. Home's list brings page 3, and the book then opens there without the server's word, so nothing
    // is sent before the first page turn.
    await phone.goto("");
    await expect
      .poll(() => placeHere(phone, book), "the server's list puts page 3 here")
      .toEqual({ locator: "3", isSent: true });
    devices.libraryNetwork("refuses");
    await devices.openFromHome(book);
    await expect(pageField(phone)).toHaveValue("3");
    expect(await devices.turnPages(1)).toBe("4");
    await expect.poll(() => placeHere(phone, book), "page 4 waits to be sent").toEqual({ locator: "4", isSent: false });

    devices.libraryNetwork("works");
    await devices.backToHome(book);
    await expect.poll(() => devices.placeOnServer(book), "the server takes the page that was turned last").toBe("4");
    await expect.poll(() => placeHere(phone, book)).toEqual({ locator: "4", isSent: true });
  });

  it("goes with a count of its own when the page before it went the same way and neither was kept", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    expect(await devices.turnPages(1)).toBe("2");
    await expect.poll(() => devices.placeOnServer(book)).toBe("2");
    const kept = sentBy(devices).at(-1);

    await losePlaceWrites(phone);
    for (const page of ["3", "4"]) {
      await phone.keyboard.press("ArrowRight");
      await expect(pageField(phone)).toHaveValue(page);
      await goAway(phone);
      await expect.poll(() => devices.placeOnServer(book), `the write of page ${page} arrives`).toBe(page);
    }
    const [first, second] = sentBy(devices).slice(-2);
    expect(first, "the first went with the count that was held back for it").toMatchObject({
      locator: "3",
      device: kept?.device,
    });
    expect(first?.turn).toBeGreaterThan(kept?.turn ?? Infinity);
    expect(second?.locator).toBe("4");
    expect(second?.turn, "the second went with the count after it").toBeGreaterThan(first?.turn ?? Infinity);
    expect(second?.device).toBe(first?.device);
  });

  it("is kept with the count it was sent with, and the next page turn has a higher one", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    expect(await devices.turnPages(1)).toBe("2");
    await expect
      .poll(() => placeHere(phone, book), "page 2 is sent and marked as sent")
      .toEqual({ locator: "2", isSent: true });

    await phone.keyboard.press("ArrowRight");
    await expect(pageField(phone)).toHaveValue("3");
    await goAway(phone);
    await expect
      .poll(() => placeHere(phone, book), "page 3 is kept, sent and marked as sent")
      .toEqual({ locator: "3", isSent: true });
    const onTheWayOut = sentBy(devices).at(-1);
    expect(onTheWayOut?.locator).toBe("3");
    expect(onTheWayOut).toHaveProperty("turn");
    expect((await recordHere(phone, book))?.turn, "the place here has the count it went with").toBe(onTheWayOut?.turn);

    expect(await devices.turnPages(1)).toBe("4");
    await expect.poll(() => devices.placeOnServer(book)).toBe("4");
    expect(sentBy(devices).at(-1)?.turn).toBeGreaterThan(onTheWayOut?.turn ?? Infinity);
  });
});

test.describe("a page turned without a network in a browser that counts its page turns", () => {
  it("goes later with the count it was given then, and with the time it was read", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(1)).toBe("2");
    await expect.poll(() => placeHere(phone, book), "page 2 waits to be sent").toEqual({ locator: "2", isSent: false });
    const refused = sentBy(devices).at(-1);
    expect(refused, "the write that found no network had no time").toMatchObject({
      locator: "2",
      turn: FIRST_PAGE_TURN,
    });
    expect(refused).not.toHaveProperty("readAt");

    devices.libraryNetwork("works");
    await devices.backToHome(book);
    await expect.poll(() => placeHere(phone, book), "Home sends page 2").toEqual({ locator: "2", isSent: true });
    const later = sentBy(devices).at(-1);
    expect(later, "it goes as the same page turn of the same browser").toMatchObject({
      locator: "2",
      device: refused?.device,
      turn: FIRST_PAGE_TURN,
    });
    expect(later).toHaveProperty("readAt");
    expect(await devices.placeOnServer(book)).toBe("2");
  });
});

test.describe("the place of a book whose page waited and was sent by Home", () => {
  it("is still that page when a list that left the server before its write was answered arrives after it", async ({
    devices,
  }) => {
    const { phone } = devices;
    const one = await devices.upload("pdf");
    const other = await devices.upload("pdf");
    await phone.goto("");
    await devices.saveForOffline(one);
    await devices.saveForOffline(other);
    // Two places wait. Home sends one after the other, so a list can arrive between the two answers.
    devices.libraryNetwork("refuses");
    for (const book of [one, other]) {
      await devices.openFromHome(book);
      await devices.goToPage("3");
      await expect
        .poll(() => placeHere(phone, book), "page 3 waits to be sent")
        .toEqual({ locator: "3", isSent: false });
      if (book === one) await devices.backToHome(book);
    }

    const writes = await holdWrites(phone, 2);
    const lists = await holdAnswers(phone, LISTS);
    devices.libraryNetwork("works");
    await devices.backToHome(other);
    await expect
      .poll(lists.held, "Home asked for a list, and the answer has the places from before")
      .toBeGreaterThan(0);
    await expect.poll(() => writes.books().length, "Home sends the first place that waits").toBe(1);
    const first = writes.books()[0] === one.id ? one : other;

    writes.letNextGo();
    await expect
      .poll(() => placeHere(phone, first), "its page is sent and marked as sent")
      .toEqual({ locator: "3", isSent: true });
    await expect.poll(() => writes.books().length, "the other place is on its way").toBe(2);
    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    lists.letGo();
    await expect.poll(placeWrites, "Home hands a list over").toBeGreaterThan(before);
    expect(await placeHere(phone, first), "the list from before changes nothing").toEqual({
      locator: "3",
      isSent: true,
    });

    devices.libraryNetwork("refuses");
    writes.letNextGo();
    await devices.openFromHome(first);
    await expect(pageField(phone), "without a network the book opens where it was read last").toHaveValue("3");
  });
  it("is still that page when the first list in another order left the server before the answer and arrives after it", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await phone.goto("");
    await devices.saveForOffline(book);
    devices.libraryNetwork("refuses");
    await devices.openFromHome(book);
    await devices.goToPage("3");
    await expect.poll(() => placeHere(phone, book), "page 3 waits to be sent").toEqual({ locator: "3", isSent: false });

    const writes = await holdWrites(phone, 1);
    await holdAnswers(phone, LISTS_BY_DATE);
    const byTitle = await holdAnswers(phone, LISTS_BY_TITLE);
    devices.libraryNetwork("works");
    await devices.backToHome(book);
    await expect.poll(() => writes.books().length, "Home sends the place that waits").toBe(1);
    // Home hasn't shown this order yet, so no list in it is kept and this one is the first.
    await phone.getByRole("combobox", { name: "Sort by" }).selectOption("title");
    await expect.poll(byTitle.held, "the list left the server with the place from before").toBe(1);

    writes.letNextGo();
    await expect
      .poll(() => placeHere(phone, book), "its page is sent and marked as sent")
      .toEqual({ locator: "3", isSent: true });
    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    byTitle.letGo();
    await expect.poll(placeWrites, "Home hands a list over").toBeGreaterThan(before);
    expect(await placeHere(phone, book), "the list from before changes nothing").toEqual({
      locator: "3",
      isSent: true,
    });
    await expect(
      phone.getByRole("button", { name: `Open ${book.title}` }).first(),
      "Home has its list in the new order",
    ).toBeVisible();
  });

  it("is still that page when its write is answered while a list that came before is being handed over", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(3)).toBe("4");
    await expect.poll(() => placeHere(phone, book), "page 4 waits to be sent").toEqual({ locator: "4", isSent: false });

    // The copies' details are written first and the places after them, so the list is stopped before it gets to those.
    const copies = await holdCopyWrites(phone);
    const writes = await holdWrites(phone, 1);
    devices.libraryNetwork("works");
    await devices.backToHome(book);
    await expect.poll(() => writes.books().length, "Home sends the place that waits").toBe(1);
    await expect.poll(copies.waiting, "a list with the place from before has come and is handed over").toBe(1);

    // The browser goes through the writes of the places in the order they were made: the answer's is the first.
    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    writes.letNextGo();
    await expect.poll(placeWrites, "the server has page 4, and its answer is taken").toBe(before + 1);
    expect(await devices.placeOnServer(book)).toBe("4");
    await copies.letGo();
    await expect.poll(placeWrites, "the list gets to the places after it").toBe(before + 2);
    expect(await placeHere(phone, book), "page 4 stays, marked as sent").toEqual({ locator: "4", isSent: true });

    devices.libraryNetwork("refuses");
    await devices.openFromHome(book);
    await expect(pageField(phone), "without a network the book opens where it was read last").toHaveValue("4");
  });

  it("doesn't take the places of a list that is being handed over when the reader is signed out by then", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    await expect
      .poll(() => placeHere(phone, book), "the place it opened at is sent")
      .toEqual({ locator: "1", isSent: true });

    await devices.readElsewhere(book, "5");
    const copies = await holdCopyWrites(phone);
    await devices.backToHome(book);
    await expect.poll(copies.waiting, "a list with the page that was read elsewhere is handed over").toBe(1);
    await phone.route(LISTS_BY_TITLE, (route) => route.fulfill({ status: 401, json: { error: "unauthorized" } }));
    await phone.getByRole("combobox", { name: "Sort by" }).selectOption("title");
    await expect(phone.getByRole("button", { name: `Open ${book.title}` }), "Home and its lists are gone").toHaveCount(
      0,
    );

    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    await copies.letGo();
    await expect.poll(placeWrites, "the list gets to the places").toBe(before + 1);
    expect(await placeHere(phone, book), "the place is the one from before").toEqual({ locator: "1", isSent: true });
  });

  it("leaves a place that came with a later list when the list Home kept takes the row of an answer", async ({
    devices,
  }) => {
    const { phone } = devices;
    const one = await devices.upload("pdf");
    const other = await devices.upload("pdf");
    const elsewhere = await devices.upload("pdf");
    await phone.goto("");
    for (const book of [one, other, elsewhere]) await devices.saveForOffline(book);
    devices.libraryNetwork("refuses");
    for (const book of [one, other]) {
      await devices.openFromHome(book);
      await devices.goToPage("3");
      await expect
        .poll(() => placeHere(phone, book), "page 3 waits to be sent")
        .toEqual({ locator: "3", isSent: false });
      if (book === one) await devices.backToHome(book);
    }
    await devices.readElsewhere(elsewhere, "5");

    // The list in the order Home opens with stays the one from before the page was read elsewhere.
    const writes = await holdWrites(phone, 2);
    await holdAnswers(phone, LISTS_BY_DATE);
    devices.libraryNetwork("works");
    await devices.backToHome(other);
    await expect.poll(() => writes.books().length, "Home sends the first place that waits").toBe(1);
    const sort = phone.getByRole("combobox", { name: "Sort by" });
    await sort.selectOption("title");
    await expect
      .poll(() => placeHere(phone, elsewhere), "a list in another order brings the page that was read elsewhere")
      .toEqual({ locator: "5", isSent: true });
    await sort.selectOption("recent");
    await expect(phone.getByRole("button", { name: `Open ${elsewhere.title}` }).first()).toBeVisible();

    const first = writes.books()[0] === one.id ? one : other;
    writes.letNextGo();
    await expect
      .poll(() => placeHere(phone, first), "the first page is sent, and its row is in the list Home kept")
      .toEqual({ locator: "3", isSent: true });
    await expect.poll(() => writes.books().length, "the other place is on its way").toBe(2);
    writes.letNextGo();
    await expect
      .poll(() => placeHere(phone, first === one ? other : one), "the other page is sent too")
      .toEqual({ locator: "3", isSent: true });

    expect(await placeHere(phone, elsewhere), "the list Home kept was not handed over as one that came").toEqual({
      locator: "5",
      isSent: true,
    });
  });
});

test.describe("a page that waited and was sent twice, by an opening and by Home", () => {
  it("keeps the later place of the answer that came first when the other answer comes after it", async ({
    devices,
  }) => {
    const { phone } = devices;
    // The phone's page counts as read before the one that is read elsewhere, whatever the clock of this machine does.
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(1)).toBe("2");
    await expect
      .poll(() => placeHere(phone, book), "page 2 is still to be sent")
      .toEqual({ locator: "2", isSent: false });

    const first = await holdAnswers(phone, PLACE_WRITES, 1);
    devices.libraryNetwork("works");
    await devices.openByAddress(book);
    await expect.poll(first.held, "the opening sent page 2, and the answer is on its way").toBe(1);
    await expect(pageField(phone), "the book opens at the phone's page meanwhile").toHaveValue("2");
    await devices.readElsewhere(book, "5");

    // No list arrives from here on. One that came after the answer that is held back would put the later place there
    // again, as it does with a network.
    await holdAnswers(phone, LISTS);
    await devices.backToHome(book);
    await expect
      .poll(() => placeHere(phone, book), "Home sent page 2 again, and its answer has the later page")
      .toEqual({ locator: "5", isSent: true });

    devices.libraryNetwork("refuses");
    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    first.letGo();
    await expect.poll(placeWrites, "the answer that was held back is taken").toBeGreaterThan(before);
    expect(await placeHere(phone, book), "the later place stays").toEqual({ locator: "5", isSent: true });
    await devices.openFromHome(book);
    await expect(pageField(phone), "without a network the book opens there").toHaveValue("5");
  });

  it("keeps it too when both answers are taken the other way round while a list is being handed over", async ({
    devices,
  }) => {
    const { phone } = devices;
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.download(book);
    const opened = nextWriteAnswered(phone);
    await devices.openFromHome(book);
    await opened;
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(1)).toBe("2");
    await expect
      .poll(() => placeHere(phone, book), "page 2 is still to be sent")
      .toEqual({ locator: "2", isSent: false });

    const first = await holdAnswers(phone, PLACE_WRITES, 1);
    devices.libraryNetwork("works");
    await devices.openByAddress(book);
    await expect.poll(first.held, "the opening sent page 2, and the answer is on its way").toBe(1);
    await expect(pageField(phone), "the book opens at the phone's page meanwhile").toHaveValue("2");
    await devices.readElsewhere(book, "5");

    const copies = await holdCopyWrites(phone);
    const placeWrites = await countPlaceWrites(phone);
    const before = await placeWrites();
    await devices.backToHome(book);
    await expect.poll(copies.waiting, "a list is handed over").toBe(1);
    await expect.poll(placeWrites, "Home sent page 2 again, and its answer has the later page").toBe(before + 1);
    // The row in the kept list is from the answer that is taken last, which has the earlier page.
    first.letGo();
    await expect.poll(placeWrites, "the answer that was held back is taken").toBe(before + 2);
    await copies.letGo();
    await expect.poll(placeWrites, "the list gets to the places").toBe(before + 3);
    expect(await placeHere(phone, book), "the later place stays").toEqual({ locator: "5", isSent: true });
  });
});
