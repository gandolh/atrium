import type { Page } from "@playwright/test";

import { it, type Book } from "./devices";
import { expect, test } from "./fixtures";

// The paths that `.claude/skills/verify-reading-place` finds, in the browser and against a running server. Each test
// does the steps, and `test.fail()` stands right before the rule that the code breaks today. A test turns red on the day
// its rule holds, and the mark comes off then.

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

test.describe("the place of a book that was read with a network", () => {
  it("is still the page that was sent after Home drew the list it kept (today the book then opens at its start)", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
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

    test.fail();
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
});
