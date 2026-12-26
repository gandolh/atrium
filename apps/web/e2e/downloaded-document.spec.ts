import type { Page } from "@playwright/test";

import { it, PAST_THE_DEBOUNCE_MS, pageField, type Book, type Devices } from "./devices";
import { expect, test } from "./fixtures";
import { expectToWaitFor } from "./stopped-clock";

// A document published from LaTeX has a new file after each publishing. A book's file never changes.

const SERVER_WAIT_MS = 2000;
const FILE_WAIT_MS = 3000;
const DOWNLOAD_WAIT_MS = 2000;

test.describe.configure({ timeout: 90_000 });

async function expectEdition(phone: Page, edition: string): Promise<void> {
  await expect(phone.getByText(`${edition} edition, sheet`).first()).toBeVisible({ timeout: 20_000 });
}

/** The status of every answer to a request for the file. */
function answersForTheFile(phone: Page, book: Book): number[] {
  const statuses: number[] = [];
  phone.on("response", (response) => {
    if (new URL(response.url()).pathname.endsWith(`/library/${book.id}/file`)) statuses.push(response.status());
  });
  return statuses;
}

async function delayTheFile(phone: Page, book: Book, ms: number): Promise<void> {
  await phone.route(`**/library/${book.id}/file*`, async (route) => {
    await new Promise((done) => setTimeout(done, ms));
    await route.fallback();
  });
}

async function publishAgain(devices: Devices, book: Book, edition: string): Promise<string | undefined> {
  await devices.publishAgain(book.projectId ?? "", edition);
  return (await devices.versionsOf(book)).versions[0]?.id;
}

/** Every record that is kept in this browser, but for the browser's own count. A file stands there by its size. */
async function everyRecord(phone: Page): Promise<Record<string, unknown>[]> {
  return phone.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("ebook-reader:offline");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records: Record<string, unknown>[] = [];
    for (const store of db.objectStoreNames) {
      const rows = await new Promise<Record<string, unknown>[]>((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      });
      for (const row of rows) records.push({ store, ...row, ...(row.blob instanceof Blob && { blob: row.blob.size }) });
    }
    db.close();
    return records.filter(({ key }) => key !== "~this-browser");
  });
}

test.describe("a downloaded document", () => {
  it("opens at its new version, and goes on doing so without a network", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    const answers = answersForTheFile(phone, book);
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    expect(answers, "nothing new").toEqual([]);
    await devices.backToHome(book);

    await publishAgain(devices, book, "Second");
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
    await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText("Version 2");
    expect(answers).toEqual([200]);

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    await expect(phone.getByRole("button", { name: "Choose a version" })).toHaveCount(0);

    devices.libraryNetwork("works");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    expect(answers, "the new copy is the one to open").toEqual([200]);
  });

  it("that was downloaded before copies said which version they are is compared once", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await devices.forgetWhichFileTheCopyIs(book);
    const answers = answersForTheFile(phone, book);
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(answers).toEqual([200]);
  });

  it("opens its copy after two seconds when the server is silent", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    devices.libraryNetwork("is silent");
    await expectToWaitFor(phone, book, SERVER_WAIT_MS);
    await expectEdition(phone, "First");
  });

  it("opens its copy after three seconds when only the new version's file doesn't come", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    let isAsked = false;
    await phone.route(`**/library/${book.id}/file*`, () => void (isAsked = true));
    await expectToWaitFor(phone, book, FILE_WAIT_MS, () => isAsked);
    await expectEdition(phone, "First");
  });

  it("isn't swapped by an answer that comes too late, and opens with it the next time", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await devices.openByAddress(book);
    await devices.goToPage("5");
    await devices.readElsewhere(book, "3", await publishAgain(devices, book, "Second"));
    const answers = answersForTheFile(phone, book);
    await delayTheFile(phone, book, FILE_WAIT_MS + 2500);
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(answers, "it opened before the answer").toEqual([]);
    await expect.poll(() => answers, { timeout: 10_000 }).toEqual([200]);
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    await expectEdition(phone, "First");

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    expect(await devices.settledPage(), "where the server said, when it was heard last").toBe("3");
  });

  for (const elsewhere of [null, "6"]) {
    it(`goes on in the new version after a page was turned in the old file, ${elsewhere ? "and gives way to a later page" : "and sends its page"}`, async ({
      devices,
    }) => {
      const { phone } = devices;
      await devices.setPhoneClock(-30);
      const book = await devices.publish("First");
      await devices.download(book);
      const newest = await publishAgain(devices, book, "Second");
      await devices.readElsewhere(book, "3", newest, 60);
      const answers = answersForTheFile(phone, book);
      await delayTheFile(phone, book, FILE_WAIT_MS + 2500);
      await devices.openByAddress(book);
      await expectEdition(phone, "First");
      await expect.poll(() => answers, { timeout: 10_000 }).toEqual([200]);
      await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
      await devices.goToPage("5");
      await expectEdition(phone, "First");

      devices.libraryNetwork("refuses");
      await devices.openByAddress(book);
      await expectEdition(phone, "Second");
      expect(await devices.settledPage(), "where the server said, when it was heard last").toBe("3");
      await devices.goToPage("4");

      if (elsewhere) await devices.readElsewhere(book, elsewhere, newest);
      devices.libraryNetwork("works");
      await devices.openByAddress(book);
      await expectEdition(phone, "Second");
      expect(await devices.settledPage()).toBe(elsewhere ?? "4");
      expect(await devices.placeOnServer(book)).toBe(elsewhere ?? "4");
    });
  }

  it("keeps a page that was turned and sent in the new version while its file was still coming", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await devices.readElsewhere(book, "3", await publishAgain(devices, book, "Second"));
    const file = await devices.holdFirstAnswer(`**/library/${book.id}/file*`);
    await phone.goto(`read?book=${book.id}`);
    await expect.poll(file.asked).toBe(1);

    const tab = await devices.anotherTab();
    await tab.openByAddress(book);
    await expectEdition(tab.phone, "Second");
    await tab.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");
    await expectEdition(phone, "First");
    file.letGo();
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    tab.libraryNetwork("refuses");
    await tab.openByAddress(book);
    await expectEdition(tab.phone, "Second");
    expect(await tab.settledPage()).toBe("5");
  });

  it("opens the older version where the server said, when a page of the newest was sent while it came", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.publish("First", "Second");
    await devices.download(book);
    await devices.readElsewhere(book, "2", (await devices.versionsOf(book)).versions[1]?.id);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    devices.libraryNetwork("works");

    const tab = await devices.anotherTab();
    const file = await tab.holdFirstAnswer(`**/library/${book.id}/file*`);
    await tab.phone.goto(`read?book=${book.id}`);
    await expect.poll(file.asked).toBe(1);
    await devices.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");
    await expectEdition(tab.phone, "Second");
    file.letGo();
    await tab.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(await devices.settledPage()).toBe("2");
  });

  test.describe("whose copy became another version while it was open without a network", () => {
    const PHONE_IS_AHEAD_BY = 30;

    // The phone shows the second version, which is still the newest. The copy is the first one by now.
    async function openAlone(devices: Devices, { isVersionKnown = true } = {}): Promise<Book> {
      await devices.setPhoneClock(PHONE_IS_AHEAD_BY);
      const book = await devices.publish("First", "Second");
      await devices.download(book);
      if (!isVersionKnown) await devices.forgetWhichFileTheCopyIs(book);
      await devices.readElsewhere(book, "2", (await devices.versionsOf(book)).versions[1]?.id);
      devices.libraryNetwork("refuses");
      await devices.openByAddress(book);
      await expectEdition(devices.phone, "Second");

      const tab = await devices.anotherTab();
      await tab.openByAddress(book);
      await expectEdition(tab.phone, "First");
      expect(await tab.settledPage()).toBe("2");
      await tab.phone.close();
      return book;
    }

    async function turnAlone(devices: Devices): Promise<Book> {
      const book = await openAlone(devices);
      await devices.goToPage("5");
      expect(await devices.placeOnServer(book)).toBe("2");
      return book;
    }

    /** Another tab of the browser, with the same clock, in which nothing is open yet. */
    async function tabBeside(devices: Devices): Promise<Devices> {
      const tab = await devices.anotherTab();
      await tab.setPhoneClock(PHONE_IS_AHEAD_BY);
      return tab;
    }

    async function closeTheTab(devices: Devices): Promise<Devices> {
      const tab = await tabBeside(devices);
      await devices.phone.close();
      return tab;
    }

    async function expectInTheNewest(devices: Devices, book: Book, page: string): Promise<void> {
      await expect.poll(() => devices.placeOnServer(book)).toBe(page);
      const { versions, currentVersionId } = await devices.versionsOf(book);
      expect(currentVersionId, "in the version it was read in").toBe(versions[0]?.id);
    }

    for (const way of ["while it is open", "when Home opens"] as const) {
      it(`sends its page once the network is back, ${way}`, async ({ devices }) => {
        const book = await turnAlone(devices);
        if (way === "while it is open") await devices.networkComesBack();
        else {
          devices.libraryNetwork("works");
          await devices.backToHome(book);
        }
        await expectInTheNewest(devices, book, "5");
      });
    }

    it("sends its page after the tab was closed, when Home opens with the network back", async ({ devices }) => {
      const book = await openAlone(devices);
      const before = (await everyRecord(devices.phone)).filter(({ store }) => store === "profile-progress");
      await devices.goToPage("5");
      expect(await devices.placeOnServer(book)).toBe("2");

      const tab = await closeTheTab(devices);
      await tab.phone.goto("");
      await expectInTheNewest(tab, book, "5");
      await tab.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
      expect(tab.writes).toHaveLength(1);
      const after = (await everyRecord(tab.phone)).filter(({ store }) => store === "profile-progress");
      expect(after).toEqual(before);
    });

    it("opens the new copy at its own place without a network, and sends the page after that", async ({ devices }) => {
      const book = await turnAlone(devices);
      const tab = await closeTheTab(devices);
      tab.libraryNetwork("refuses");
      await tab.openByAddress(book);
      await expectEdition(tab.phone, "First");
      expect(await tab.settledPage()).toBe("2");

      tab.libraryNetwork("works");
      await tab.phone.goto("");
      await expectInTheNewest(tab, book, "5");
    });

    it("leaves every other record in the browser as it was, once its page was sent", async ({ devices }) => {
      const book = await openAlone(devices);
      const before = await everyRecord(devices.phone);
      await devices.goToPage("5");
      const kept = await everyRecord(devices.phone);
      expect(kept).toHaveLength(before.length + 1);
      expect(kept).toEqual(expect.arrayContaining(before));
      await devices.networkComesBack();
      await expectInTheNewest(devices, book, "5");
      expect(await everyRecord(devices.phone)).toEqual(before);
    });

    it("keeps the page that was turned while the answer for the one before was on its way", async ({ devices }) => {
      const { phone } = devices;
      const book = await openAlone(devices);
      devices.libraryNetwork("works");
      const write = await devices.holdFirstAnswer("**/progress");
      await devices.goToPage("5");
      await expect.poll(write.asked).toBe(1);
      devices.libraryNetwork("refuses");
      await devices.goToPage("6");
      const answered = phone.waitForResponse((answer) => answer.request().method() === "PATCH");
      write.letGo();
      await answered;
      await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);

      const tab = await closeTheTab(devices);
      await tab.phone.goto("");
      await expectInTheNewest(tab, book, "6");
    });

    it("sends the page the tab was left by, also when another tab counted on meanwhile", async ({ devices }) => {
      const book = await turnAlone(devices);
      const tab = await tabBeside(devices);
      await tab.openByAddress(book);
      await tab.goToPage("3");
      expect(await devices.placeOnServer(book)).toBe("3");
      await pageField(devices.phone).fill("6");
      await devices.phone.keyboard.press("Enter");
      await expect(pageField(devices.phone)).toHaveValue("6");
      await devices.phone.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      await devices.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
      await devices.phone.close();

      await tab.phone.goto("");
      await expectInTheNewest(tab, book, "6");
    });

    for (const where of ["on Home", "in the copy"] as const) {
      it(`gives way to a later page of the new copy when the network comes back ${where}`, async ({ devices }) => {
        const book = await turnAlone(devices);
        const tab = await closeTheTab(devices);
        tab.libraryNetwork("refuses");
        await tab.openByAddress(book);
        await expectEdition(tab.phone, "First");
        await tab.goToPage("3");
        if (where === "on Home") await tab.backToHome(book);
        await tab.networkComesBack();
        if (where === "in the copy") await tab.backToHome(book);

        await expect.poll(() => tab.placeOnServer(book)).toBe("3");
        await tab.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
        expect(await tab.placeOnServer(book)).toBe("3");
        const { versions, currentVersionId } = await tab.versionsOf(book);
        expect(currentVersionId, "in the version of the copy").toBe(versions[1]?.id);
      });
    }

    it("is sent when the later page of the new copy is in a version that isn't read any more", async ({ devices }) => {
      const book = await turnAlone(devices);
      const tab = await closeTheTab(devices);
      tab.libraryNetwork("refuses");
      await tab.openByAddress(book);
      await expectEdition(tab.phone, "First");
      await tab.goToPage("3");
      await tab.readElsewhere(book, "4", (await tab.versionsOf(book)).versions[0]?.id);
      await tab.networkComesBack();
      await expectInTheNewest(tab, book, "5");
    });

    it("goes with the download when that is removed", async ({ devices }) => {
      const book = await turnAlone(devices);
      const tab = await closeTheTab(devices);
      tab.libraryNetwork("refuses");
      await tab.phone.goto("");
      const ofTheBook = async () =>
        (await everyRecord(tab.phone)).filter((row) => JSON.stringify(row).includes(book.id));
      expect(await ofTheBook()).toHaveLength(4);
      await tab.phone.getByRole("button", { name: `Remove ${book.title} from offline downloads` }).click();
      await expect.poll(ofTheBook).toEqual([]);
    });

    it("keeps no record of its page when nobody knows which version that is", async ({ devices }) => {
      await openAlone(devices, { isVersionKnown: false });
      const before = await everyRecord(devices.phone);
      await devices.goToPage("5");
      expect(await everyRecord(devices.phone)).toEqual(before);
    });

    it("sends each of its pages once", async ({ devices }) => {
      await turnAlone(devices);
      devices.writes.length = 0;
      await devices.networkComesBack();
      expect(devices.writes).toHaveLength(1);
      await devices.goToPage("6");
      expect(devices.writes).toHaveLength(2);
      await devices.networkComesBack();
      expect(devices.writes).toHaveLength(2);
    });

    for (const end of ["the document is gone", "its version isn't read any more"] as const) {
      it(`forgets its page when ${end}`, async ({ devices }) => {
        const book = await openAlone(devices);
        const before = await everyRecord(devices.phone);
        await devices.goToPage("5");
        if (end === "the document is gone") await devices.remove(book);
        else await publishAgain(devices, book, "Third");
        let asked = 0;
        devices.phone.on("request", (request) => {
          if (request.url().includes(`/library/${book.id}/versions`)) asked += 1;
        });
        devices.writes.length = 0;
        await devices.networkComesBack();
        expect(asked, "it asks whether the page still counts").toBeGreaterThan(0);
        asked = 0;
        await devices.networkComesBack();
        expect(asked, "and not again").toBe(0);
        expect(devices.writes).toEqual([]);
        expect(await everyRecord(devices.phone), "no record of it is left").toEqual(before);
      });

      it(`keeps no record of a page that is turned when ${end}`, async ({ devices }) => {
        const book = await openAlone(devices);
        const before = await everyRecord(devices.phone);
        if (end === "the document is gone") await devices.remove(book);
        else await publishAgain(devices, book, "Third");
        devices.libraryNetwork("works");
        await devices.goToPage("5");
        expect(devices.writes).toEqual([]);
        expect(await everyRecord(devices.phone)).toEqual(before);
      });
    }
  });

  it("downloads a new version once, however often it is opened meanwhile", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    const asked: string[] = [];
    phone.on("request", (request) => {
      if (request.url().includes(`/library/${book.id}/file`)) asked.push(request.url());
    });
    await delayTheFile(phone, book, FILE_WAIT_MS + 3500);
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    await devices.backToHome(book);
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
    expect(asked).toHaveLength(1);
  });

  it("starts the download again when it has been silent for half a minute", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    let asked = 0;
    await phone.route(`**/library/${book.id}/file*`, async (route) => {
      asked += 1;
      if (asked > 1) await route.fallback();
    });
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    await phone.waitForTimeout(30_000);
    await devices.backToHome(book);
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
    expect(asked).toBe(2);
  });

  it("opens its copy while the server doesn't say where the new version was read", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await devices.readElsewhere(book, "3", await publishAgain(devices, book, "Second"));
    const row = new RegExp(`/library/${book.id}$`);
    await phone.route(row, () => undefined);
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    await devices.turnPages(1);
    expect(await devices.placeOnServer(book), "a page of the old version changes nothing").toBe("3");

    await phone.unroute(row);
    await devices.backToHome(book);
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
    expect(await devices.settledPage()).toBe("3");
  });

  it("keeps the page of its copy without a network after a new version came out", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await devices.openFromHome(book);
    await devices.goToPage("4");
    await devices.backToHome(book);
    await publishAgain(devices, book, "Second");
    await phone.goto("");
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(await devices.settledPage()).toBe("4");
  });

  it("waits for a new file that comes slowly", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    await phone.evaluate((id) => {
      const send = window.fetch;
      window.fetch = async (input, init) => {
        const answer = await send(input, init);
        if (!String(input).includes(`/library/${id}/file`)) return answer;
        const bytes = new Uint8Array(await answer.arrayBuffer());
        const piece = Math.ceil(bytes.length / 5);
        const slowly = new ReadableStream({
          start: async (body) => {
            for (let at = 0; at < bytes.length; at += piece) {
              await new Promise((done) => setTimeout(done, 1000));
              body.enqueue(bytes.subarray(at, at + piece));
            }
            body.close();
          },
        });
        return new Response(slowly, { headers: answer.headers });
      };
    }, book.id);
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
  });

  it("opens its copy when the new file stops coming halfway", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    await phone.evaluate((id) => {
      const send = window.fetch;
      window.fetch = (input, init) => {
        if (!String(input).includes(`/library/${id}/file`)) return send(input, init);
        const half = new ReadableStream({ start: (body) => body.enqueue(new TextEncoder().encode("%PDF-1.7")) });
        return Promise.resolve(new Response(half, { headers: { ETag: '"half"' } }));
      };
    }, book.id);
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
  });

  it("opens the new version at that one's page, not at a page of the old one", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    const second = await publishAgain(devices, book, "Second");
    await devices.readElsewhere(book, "3", second);
    devices.libraryNetwork("refuses");
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    await pageField(phone).fill("5");
    await phone.keyboard.press("Enter");
    await expect(pageField(phone)).toHaveValue("5");
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    devices.libraryNetwork("works");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    expect(await devices.settledPage()).toBe("3");
  });
});

it("a document that isn't downloaded opens at its new version when it was open before", async ({ devices }) => {
  const { phone } = devices;
  const book = await devices.publish("First");
  await phone.goto("");
  await devices.openFromHome(book);
  await expectEdition(phone, "First");
  await devices.backToHome(book);
  await publishAgain(devices, book, "Second");
  await devices.openFromHome(book);
  await expectEdition(phone, "Second");
  await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText("Version 2");
});

it("a book still opens after half a minute in which nothing of it came", async ({ devices }) => {
  const { phone } = devices;
  const book = await devices.upload("pdf");
  await delayTheFile(phone, book, 32_000);
  await phone.goto(`read?book=${book.id}`);
  await expect(pageField(phone)).toBeVisible({ timeout: 45_000 });
});

it("a downloaded book opens without a request for its file", async ({ devices }) => {
  const { phone } = devices;
  const book = await devices.upload("epub");
  await devices.download(book);
  const asked: string[] = [];
  phone.on("request", (request) => {
    if (request.url().includes(`/library/${book.id}/file`)) asked.push(request.url());
  });
  await devices.openFromHome(book);
  await devices.openByAddress(book);
  expect(asked).toEqual([]);
});

it("a page read after the phone's clock was set back is still sent", async ({ devices }) => {
  await devices.setPhoneClock(30);
  const book = await devices.upload("pdf");
  await devices.readElsewhere(book, "2", undefined, 60);
  await devices.download(book);
  await devices.turnPhoneClockBack(60);
  devices.libraryNetwork("refuses");
  await devices.openByAddress(book);
  expect(await devices.settledPage()).toBe("2");
  await devices.goToPage("5");
  expect(await devices.placeOnServer(book)).toBe("2");

  devices.libraryNetwork("works");
  await devices.phone.goto("");
  await expect.poll(() => devices.placeOnServer(book)).toBe("5");
});

it("a download waits two seconds for the place, and keeps one that comes later", async ({ devices }) => {
  const { phone } = devices;
  const book = await devices.upload("pdf");
  let answer = () => undefined as void;
  const isAnswered = new Promise<void>((resolve) => (answer = resolve));
  const place = new RegExp(`/library/${book.id}$`);
  let asked = 0;
  await phone.route(place, async (route) => {
    asked += 1;
    await isAnswered;
    await route.fallback();
  });

  await phone.clock.install();
  await phone.goto("");
  const save = phone.getByRole("button", { name: `Save ${book.title} for offline reading` });
  await expect(save).toBeVisible();
  // Home hasn't heard of it.
  await devices.readElsewhere(book, "7");
  await phone.clock.pauseAt((await phone.evaluate(() => Date.now())) + 1000);
  await save.click();
  await expect.poll(() => asked, "the file is here, and the place is asked for").toBe(1);
  await phone.clock.runFor(DOWNLOAD_WAIT_MS - 100);
  await expect(phone.getByRole("status", { name: `Downloading ${book.title}` })).toBeVisible();
  await phone.clock.runFor(100);
  const isDownloaded = phone.getByRole("button", { name: `Remove ${book.title} from offline downloads` });
  // What draws it needs a moment of the clock too.
  await expect(async () => {
    await phone.clock.runFor(10);
    await expect(isDownloaded).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 5000 });

  await phone.clock.resume();
  const late = phone.waitForResponse(place);
  answer();
  await late;
  await phone.unroute(place);
  devices.libraryNetwork("refuses");
  await devices.openByAddress(book);
  expect(await devices.settledPage()).toBe("7");
});
