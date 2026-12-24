import type { Page } from "@playwright/test";

import { it, pageField, type Book } from "./devices";
import { expect, test } from "./fixtures";

// The paths that `.claude/skills/verify-reading-place` finds, in the browser and against a running server. Each test
// does the steps. Where the code still breaks a rule, `test.fail()` stands right before it: that test turns red on the
// day its rule holds, and the mark comes off then.

test.describe.configure({ timeout: 90_000 });

interface PlaceHere {
  locator: string | null;
  isSent: boolean;
}

async function placeHere(phone: Page, book: Book): Promise<PlaceHere | null> {
  return phone.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ebook-reader:offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<{ id: string; locator: string | null; updatedAt: number; syncedAt: number }[]>(
      (resolve) => {
        const request = db.transaction("profile-progress").objectStore("profile-progress").getAll();
        request.onsuccess = () => resolve(request.result);
      },
    );
    db.close();
    const row = rows.find((kept) => kept.id === id);
    return row ? { locator: row.locator, isSent: row.updatedAt <= row.syncedAt } : null;
  }, book.id);
}

function isWriteOf(locator: string, body: string | null): boolean {
  return (JSON.parse(body ?? "{}") as { locator?: string }).locator === locator;
}

const PLACE_WRITES = "**/atrium-api/library/*/progress";
const LISTS = /\/atrium-api\/library\?sort=/;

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
    // The list that is asked for when the page is sent doesn't arrive, so the one Home kept is from before.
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

  it("is the page turned last when its write arrives before the one of the page before it (today the server keeps the earlier page)", async ({
    devices,
  }) => {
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

    test.fail();
    expect(await devices.placeOnServer(book), "the server has the page that was turned last").toBe("3");
  });

  it("is what Home shows when it is drawn without a network", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    let isListed = false;
    phone.on("response", (answer) => {
      if (!LISTS.test(answer.url())) return;
      const has = (rows: Book[]) => rows.some((row) => row.id === book.id && row.locator === "3");
      void answer.json().then(
        (rows: Book[]) => (isListed ||= has(rows)),
        () => undefined,
      );
    });
    await devices.openFromHome(book);
    expect(await devices.turnPages(2)).toBe("3");
    await expect.poll(() => isListed, "a list that has page 3 is asked for when its write is answered").toBe(true);

    devices.libraryNetwork("refuses");
    await devices.backToHome(book);
    await expect(phone.locator('[style="width: 38%;"]').first(), "Home shows how far page 3 is").toBeVisible();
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
});
