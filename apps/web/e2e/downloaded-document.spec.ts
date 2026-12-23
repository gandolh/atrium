import type { Page } from "@playwright/test";

import { it, PAST_THE_DEBOUNCE_MS, pageField, type Book, type Devices } from "./devices";
import { expect, test } from "./fixtures";

// A document published from LaTeX has a new file after each publishing. A book's file never changes.

const FILE_WAIT_MS = 3000;
const ROOM_MS = 900;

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

async function publishAgain(devices: Devices, book: Book, edition: string): Promise<string | undefined> {
  await devices.publishAgain(book.projectId ?? "", edition);
  return (await devices.versionsOf(book)).versions[0]?.id;
}

test.describe("a downloaded document", () => {
  it("opens at its new version, and goes on doing so without a network", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    const answers = answersForTheFile(phone, book);
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    expect(answers, "nothing new").toEqual([304]);
    await devices.backToHome(book);

    await publishAgain(devices, book, "Second");
    await devices.openFromHome(book);
    await expectEdition(phone, "Second");
    await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText("Version 2");
    expect(answers).toEqual([304, 200]);

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    await expect(phone.getByRole("button", { name: "Choose a version" })).toHaveCount(0);

    devices.libraryNetwork("works");
    await devices.openByAddress(book);
    expect(answers, "the new copy is known to the server").toEqual([304, 200, 304]);
  });

  it("that was downloaded before copies had a validator is fetched once more", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await phone.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("ebook-reader:offline");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const store = db.transaction("books", "readwrite").objectStore("books");
      const row = await new Promise<{ etag?: string }>((resolve) => {
        const request = store.get(id);
        request.onsuccess = () => resolve(request.result);
      });
      if (!row.etag) throw new Error("the download kept no validator");
      delete row.etag;
      store.put(row);
      await new Promise((resolve) => (store.transaction.oncomplete = resolve));
      db.close();
    }, book.id);

    const asked: (string | null)[] = [];
    await phone.route(`**/library/${book.id}/file`, async (route) => {
      asked.push(await route.request().headerValue("if-none-match"));
      await route.fallback();
    });
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(asked).toHaveLength(2);
    expect(asked[0]).toBeNull();
    expect(asked[1]).toMatch(/^W\//);
  });

  it("opens its copy after three seconds when the server is silent", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    const usual = Math.max(await devices.openByAddress(book), await devices.openByAddress(book));
    await publishAgain(devices, book, "Second");
    devices.libraryNetwork("is silent");
    const alone = await devices.openByAddress(book);
    await expectEdition(phone, "First");
    expect(alone).toBeLessThan(usual + FILE_WAIT_MS + ROOM_MS);
  });

  it("isn't swapped by an answer that comes too late, and opens with it the next time", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.download(book);
    await publishAgain(devices, book, "Second");
    const answers = answersForTheFile(phone, book);
    await phone.route(`**/library/${book.id}/file`, async (route) => {
      await new Promise((done) => setTimeout(done, FILE_WAIT_MS + 2500));
      await route.fallback();
    });
    await devices.openFromHome(book);
    await expectEdition(phone, "First");
    expect(answers, "it opened before the answer").toEqual([]);
    await expect.poll(() => answers, { timeout: 10_000 }).toEqual([200]);
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    await expectEdition(phone, "First");

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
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
        if (!String(input).endsWith(`/library/${id}/file`)) return answer;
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
        if (!String(input).endsWith(`/library/${id}/file`)) return send(input, init);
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
