import type { Page } from "@playwright/test";

import { it, PAST_THE_DEBOUNCE_MS, pageField, type Book, type Devices } from "./devices";
import { apiJson, expect, test } from "./fixtures";

const SERVER_WAIT_MS = 2000;
const ROOM_MS = 900;

test.describe.configure({ timeout: 90_000 });

test.describe("a page read without a network", () => {
  it("gives way to one that was read later on another device", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    await phone.context().setOffline(true);
    expect(await devices.turnPages(2)).toBe("3");
    await devices.readElsewhere(book, "7");
    await devices.backToHome(book);

    await phone.context().setOffline(false);
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    expect(await devices.placeOnServer(book), "the older page changes nothing").toBe("7");

    await devices.openFromHome(book);
    expect(await devices.settledPage(), "the phone goes on where the other device stopped").toBe("7");
    expect(await devices.placeOnServer(book)).toBe("7");
  });

  it("wins over one that was read earlier on another device", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    await devices.readElsewhere(book, "7");
    await phone.context().setOffline(true);
    expect(await devices.turnPages(2)).toBe("3");
    await devices.backToHome(book);

    await phone.context().setOffline(false);
    await expect.poll(() => devices.placeOnServer(book), "the phone's page is sent").toBe("3");
    await expect(phone.locator('[style="width: 38%;"]').first(), "Home shows how far that is").toBeVisible();

    await devices.openFromHome(book);
    expect(await devices.settledPage()).toBe("3");
    expect(await devices.placeOnServer(book)).toBe("3");
  });

  for (const isDownloaded of [true, false]) {
    it(`is sent before ${isDownloaded ? "a downloaded" : "the"} book asks for its place, when Home didn't open in between`, async ({
      devices,
    }) => {
      const { phone } = devices;
      const book = await devices.upload("pdf");
      if (isDownloaded) await devices.download(book);
      else await phone.goto("");
      await devices.openFromHome(book);
      await devices.readElsewhere(book, "7");
      devices.libraryNetwork("refuses");
      expect(await devices.turnPages(2)).toBe("3");

      devices.libraryNetwork("works");
      await phone.reload();
      await expect(pageField(phone)).toBeVisible({ timeout: 20_000 });
      expect(await devices.settledPage()).toBe("3");
      expect(await devices.placeOnServer(book)).toBe("3");
    });
  }

  it("is sent once", async ({ devices }) => {
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(2)).toBe("3");
    await devices.backToHome(book);
    devices.writes.length = 0;
    await devices.networkComesBack();
    expect(await devices.placeOnServer(book)).toBe("3");
    expect(devices.writes).toHaveLength(1);
  });

  it("isn't lost when the book has a converted copy", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const copy = await devices.upload("epub");
    await devices.download(book);
    await devices.openFromHome(book);
    await devices.readElsewhere(book, "7");
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(2)).toBe("3");

    await devices.pair(book, copy);
    // What the phone sends takes longer than what it asks for.
    await phone.route("**/progress", async (route) => {
      if (route.request().postData()?.includes("readAt")) await new Promise((done) => setTimeout(done, 700));
      await route.fallback();
    });
    devices.libraryNetwork("works");
    await phone.reload();
    await expect(pageField(phone)).toBeVisible({ timeout: 20_000 });
    expect(await devices.settledPage()).toBe("3");
    expect(await devices.placeOnServer(book)).toBe("3");
  });

  it("is sent once too when it was kept by an app that counted no page turns", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(2)).toBe("3");
    await devices.backToHome(book);
    await phone.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("ebook-reader:offline");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const store = db.transaction("profile-progress", "readwrite").objectStore("profile-progress");
      const rows = await new Promise<Record<string, unknown>[]>((resolve) => {
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
      });
      const row = rows.find((kept) => kept.id === id);
      if (!row?.turn) throw new Error("the place already has no count");
      delete row.turn;
      store.put(row);
      await new Promise((resolve) => (store.transaction.oncomplete = resolve));
      db.close();
    }, book.id);

    devices.writes.length = 0;
    await devices.networkComesBack();
    expect(await devices.placeOnServer(book)).toBe("3");
    await devices.networkComesBack();
    expect(devices.writes, "it was marked as sent").toHaveLength(1);
  });
});

test.describe("a page turned after the phone's clock was set back, while the answer for the one before is on its way", () => {
  // The server has no count for a page that went on the way out without one, and goes by the times. So that phone's clock
  // was ahead, and is still not behind the server's once it is set back.
  for (const { way, minutesAhead } of [
    { way: "by the reader", minutesAhead: 0 },
    { way: "when the book opened", minutesAhead: 0 },
    { way: "on the way out, before the browser held a count back", minutesAhead: 60 },
  ]) {
    it(`is still sent when its own write was refused and the one before went ${way}`, async ({ devices }) => {
      const { phone } = devices;
      await devices.setPhoneClock(minutesAhead);
      const book = await devices.upload("pdf");
      await devices.download(book);
      const opened = phone.waitForResponse((answer) => answer.request().method() === "PATCH");
      await devices.openFromHome(book);
      await opened;

      const isEarlierPage = (body: string | null) => (JSON.parse(body ?? "{}") as Partial<Book>).locator === "2";
      let isAnswered = false;
      let letGo = () => undefined as void;
      const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
      const holdTheEarlier = () =>
        phone.route("**/progress", async (route) => {
          if (isAnswered || !isEarlierPage(route.request().postData())) return route.fallback();
          const response = await route.fetch();
          isAnswered = true;
          await isLetGo;
          return route.fulfill({ response });
        });
      if (way === "by the reader") {
        await holdTheEarlier();
        await devices.goToPage("2");
      } else if (way === "when the book opened") {
        devices.libraryNetwork("refuses");
        await devices.goToPage("2");
        await holdTheEarlier();
        // The opening sends the page that waits, and after two seconds it goes on without the answer.
        devices.libraryNetwork("works");
        await devices.openByAddress(book);
      } else {
        await holdTheEarlier();
        // A page that has just been loaded has kept no place yet.
        await devices.openByAddress(book);
        await phone.keyboard.press("ArrowRight");
        await expect(pageField(phone)).toHaveValue("2");
        await phone.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      }
      await expect.poll(() => isAnswered, "page 2 is on the server, and the answer is on its way").toBe(true);
      expect(await devices.placeOnServer(book)).toBe("2");

      await devices.turnPhoneClockBack(10);
      devices.libraryNetwork("refuses");
      await devices.goToPage("3");
      const taken = phone.waitForResponse((answer) => isEarlierPage(answer.request().postData()));
      letGo();
      await taken;
      await devices.backToHome(book);

      await devices.networkComesBack();
      await expect.poll(() => devices.placeOnServer(book), "page 3 is sent").toBe("3");
      await devices.openFromHome(book);
      expect(await devices.settledPage()).toBe("3");
    });
  }
});

test.describe("a page of a LaTeX document read without a network", () => {
  async function readAlone(devices: Devices, book: Book, pages: number): Promise<string> {
    await devices.download(book);
    devices.libraryNetwork("refuses");
    await devices.openFromHome(book);
    const page = await devices.turnPages(pages);
    await devices.backToHome(book);
    return page;
  }

  for (const elsewhere of ["2", null]) {
    it(`reaches the server when the document has one version, over ${elsewhere ? "an earlier page" : "no page"}`, async ({
      devices,
    }) => {
      const book = await devices.publish("First");
      if (elsewhere) await devices.readElsewhere(book, elsewhere);
      expect(await readAlone(devices, book, elsewhere ? 3 : 4)).toBe("5");

      if (elsewhere) await devices.networkComesBack();
      else {
        devices.libraryNetwork("works");
        await devices.phone.goto("");
      }
      await expect.poll(() => devices.placeOnServer(book)).toBe("5");
      const { versions, currentVersionId } = await devices.versionsOf(book);
      expect(currentVersionId).toBe(versions[0]?.id);
      await devices.openFromHome(book);
      expect(await devices.settledPage()).toBe("5");
    });
  }

  for (const way of ["from Home", "by its address"] as const) {
    it(`is where the document opens ${way}, when nobody can say which version it was`, async ({ devices }) => {
      const book = await devices.publish("First", "Second");
      const newest = (await devices.versionsOf(book)).versions[0]?.id;
      await devices.readElsewhere(book, "2", newest);
      expect(await readAlone(devices, book, 3)).toBe("5");

      if (way === "from Home") {
        await devices.networkComesBack();
        await devices.openFromHome(book);
      } else {
        devices.libraryNetwork("works");
        await devices.openByAddress(book);
      }
      expect(await devices.settledPage()).toBe("5");
      expect(await devices.placeOnServer(book)).toBe("5");
    });
  }

  it("gives way to one that was read later on another device", async ({ devices }) => {
    const book = await devices.publish("First", "Second");
    const newest = (await devices.versionsOf(book)).versions[0]?.id;
    expect(await readAlone(devices, book, 4)).toBe("5");
    await devices.readElsewhere(book, "3", newest);

    await devices.networkComesBack();
    await devices.openFromHome(book);
    expect(await devices.settledPage()).toBe("3");
  });

  it("gives way to a page that was read while the phone was still asking about the versions", async ({ devices }) => {
    const { phone } = devices;
    await devices.setPhoneClock(-30);
    const book = await devices.publish("First", "Second");
    const newest = (await devices.versionsOf(book)).versions[0]?.id;
    await devices.readElsewhere(book, "2", newest, 60);
    await devices.download(book);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);

    let answer = () => undefined as void;
    const isAnswered = new Promise<void>((resolve) => (answer = resolve));
    const asked: string[] = [];
    await phone.route(`**/library/${book.id}/versions`, async (route) => {
      asked.push(route.request().url());
      await isAnswered;
      await route.fallback();
    });
    devices.libraryNetwork("works");
    await devices.goToPage("5");
    expect(asked).not.toEqual([]);
    expect(devices.writes).toEqual([]);
    await devices.readElsewhere(book, "3", newest);
    // The clock that measures the wait goes on, so the answer took long.
    await phone.evaluate(() => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + 4000;
    });
    answer();
    await expect.poll(() => devices.writes).toHaveLength(1);
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    expect(await devices.placeOnServer(book)).toBe("3");

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    expect(await devices.settledPage(), "the phone knows the later page too").toBe("3");
  });

  it("stays when the phone's clock is behind, and the document opened without the server's word", async ({
    devices,
  }) => {
    await devices.setPhoneClock(-10);
    const book = await devices.publish("First", "Second");
    await devices.readElsewhere(book, "2", (await devices.versionsOf(book)).versions[0]?.id);
    await devices.download(book);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    devices.libraryNetwork("works");
    await devices.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    expect(await devices.settledPage(), "and here").toBe("5");
  });

  it("is not sent before a page turn when the server's word came too late", async ({ devices }) => {
    const book = await devices.publish("First", "Second");
    const newest = (await devices.versionsOf(book)).versions[0]?.id;
    await devices.readElsewhere(book, "2", newest);
    await devices.download(book);
    await devices.openFromHome(book);
    expect(await devices.settledPage()).toBe("2");
    await devices.readElsewhere(book, "6", newest);

    const { phone } = devices;
    await phone.route(new RegExp(`/library/${book.id}$`), () => undefined);
    await phone.route(`**/library/${book.id}/versions`, async (route) => {
      await new Promise((done) => setTimeout(done, 5000));
      await route.fallback();
    });
    await devices.openByAddress(book);
    await expect(phone.getByRole("button", { name: "Choose a version" })).toBeAttached({ timeout: 20_000 });
    expect(await devices.settledPage()).toBe("2");
    expect(await devices.placeOnServer(book), "the later page is still the server's").toBe("6");
  });
});

test.describe("a book saved for offline reading", () => {
  async function openAlone(devices: Devices, book: Book, page: string): Promise<void> {
    await devices.saveForOffline(book);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    expect(await devices.settledPage()).toBe(page);
  }

  it("opens where another device was, which Home hadn't heard", async ({ devices }) => {
    const book = await devices.upload("pdf");
    await devices.phone.goto("");
    await expect(devices.phone.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
    await devices.readElsewhere(book, "7");
    await openAlone(devices, book, "7");
  });

  it("keeps a page that was turned and sent while the server's word about its place was on its way", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.readElsewhere(book, "2");
    await phone.goto("");
    const place = await devices.holdFirstAnswer(new RegExp(`/library/${book.id}$`));
    await phone.getByRole("button", { name: `Save ${book.title} for offline reading` }).click();
    await expect.poll(place.asked, "the file is here, and the place is asked for").toBe(1);
    await devices.openFromHome(book);
    await devices.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");
    place.letGo();
    await devices.settledPage();

    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    expect(await devices.settledPage()).toBe("5");
  });

  it("opens where another device was in an older version of a document", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First", "Second");
    await phone.goto("");
    await expect(phone.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
    await devices.readElsewhere(book, "3", (await devices.versionsOf(book)).versions[1]?.id);
    await openAlone(devices, book, "3");
    await expect(phone.getByText("First edition, sheet 3.").first()).toBeVisible();
  });
});

test.describe("a book with a converted copy", () => {
  for (const isDownloaded of [true, false]) {
    it(`opens where it was read last after its copy was open, ${isDownloaded ? "downloaded" : "only loaded"}`, async ({
      devices,
    }) => {
      const { phone } = devices;
      const book = await devices.upload("pdf");
      const copy = await devices.upload("epub");
      await devices.pair(book, copy);
      await devices.readElsewhere(book, "2");
      if (isDownloaded) await devices.download(book);
      else {
        await phone.goto("");
        await devices.openFromHome(book);
        await devices.backToHome(book);
      }
      await devices.openFromHome(book);
      expect(await devices.settledPage()).toBe("2");
      await devices.goToPage("6");

      const switchTo = async (name: string) => {
        await phone.keyboard.press("Shift");
        await phone.getByRole("button", { name }).click();
        await phone.getByRole("dialog", { name }).getByRole("button", { name }).click();
      };
      await switchTo("Switch to EPUB");
      await expect(phone.getByRole("button", { name: "Show original PDF" })).toBeVisible();
      await devices.settledPage();
      await switchTo("Show original PDF");
      await expect(phone.getByRole("button", { name: "Switch to EPUB" })).toBeVisible();
      expect(await devices.settledPage()).toBe("6");
      await expect(phone.locator("canvas").first(), "it is a page of the PDF").toBeVisible();
      expect(await devices.placeOnServer(book)).toBe("6");
    });
  }

  it("goes on at its own page of a pair, turned right after it opened with the phone's clock behind", async ({
    devices,
  }) => {
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.pair(book, await devices.upload("epub"));
    await devices.readElsewhere(book, "2");
    await devices.openByAddress(book);
    await devices.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");
  });

  it("gives way to a page that was turned on another device while it opened", async ({ devices }) => {
    const { phone } = devices;
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    const copy = await devices.upload("epub");
    await devices.pair(book, copy);
    await devices.readElsewhere(book, "2", undefined, 60);

    let letGo = () => undefined as void;
    const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
    await phone.route("**/progress", async (route) => {
      await isLetGo;
      await route.fallback();
    });
    await devices.openByAddress(book);
    await expect.poll(() => devices.writes, "it says that it was opened").not.toHaveLength(0);
    await devices.readElsewhere(book, "7");
    letGo();
    await devices.settledPage();
    expect(await devices.placeOnServer(book)).toBe("7");
  });
});

test.describe("the row that Home has for a book and its converted copy", () => {
  const NO_BAR = "none";

  /** How wide the bar of that row is. There is none for a place at the start. */
  async function bar(devices: Devices, book: Book): Promise<string | null> {
    const row = devices.phone.getByRole("button", { name: `Open ${book.title}` }).first();
    await expect(row).toBeVisible();
    const line = row.locator('[style^="width"]');
    return (await line.count()) === 0 ? NO_BAR : line.getAttribute("style");
  }

  /** The bar of that row as the server's next list would draw it. */
  async function nextBar(devices: Devices, baseURL: string | undefined, book: Book): Promise<string> {
    if (!baseURL) throw new Error("no base URL");
    const rows = await apiJson<Book[]>(devices.phone, baseURL, "/library?sort=recent");
    const row = rows.find(({ id }) => id === book.id);
    if (!row) throw new Error("the list doesn't have the book");
    const percent = Math.round(row.progress * 100);
    return percent === 0 ? NO_BAR : `width: ${percent}%;`;
  }

  async function withCopy(devices: Devices, format: "pdf" | "epub"): Promise<{ book: Book; copy: Book }> {
    const book = await devices.upload(format);
    return { book, copy: { ...book, id: await devices.convert(book) } };
  }

  /** Home draws the list the server has now, and only then the page that waited goes. Resolves when its answer is taken. */
  async function sendTheWaitingPageAfterTheList(devices: Devices, book: Book, listed: string): Promise<void> {
    const { phone } = devices;
    let letGo = () => undefined as void;
    const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
    await phone.route("**/progress", async (route) => {
      await isLetGo;
      await route.fallback();
    });
    devices.writes.length = 0;
    devices.libraryNetwork("works");
    await devices.backToHome(book);
    await expect.poll(() => bar(devices, book), "the list has come").toBe(listed);
    await expect.poll(() => devices.writes, "Home sends the page that waited").toHaveLength(1);
    const answered = phone.waitForResponse((answer) => answer.request().method() === "PATCH");
    letGo();
    await answered;
    devices.libraryNetwork("refuses");
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  }

  async function expectTheSameFromTheServer(devices: Devices, baseURL: string | undefined, book: Book): Promise<void> {
    const shown = await bar(devices, book);
    expect(shown).toBe(await nextBar(devices, baseURL, book));
    devices.libraryNetwork("works");
    const list = devices.phone.waitForResponse((answer) => answer.url().includes("/library?sort="));
    await devices.phone.reload();
    await list;
    await expect.poll(() => bar(devices, book), "the server's list says the same").toBe(shown);
  }

  it("has the page that was just read in the copy when it is drawn without a network", async ({ devices, baseURL }) => {
    const { book, copy } = await withCopy(devices, "epub");
    await devices.readElsewhere(book, "epubcfi(/6/2!/4/2)");
    await devices.openByAddress(copy);
    await devices.goToPage("3");

    devices.libraryNetwork("refuses");
    await devices.backToHome(book);
    expect(await bar(devices, book), "not the page of the original").not.toBe("width: 50%;");
    await expectTheSameFromTheServer(devices, baseURL, book);
  });

  it("has the page that was just read in the original, after the copy was read", async ({ devices, baseURL }) => {
    const { book, copy } = await withCopy(devices, "pdf");
    await devices.readElsewhere(copy, "epubcfi(/6/2!/4/2)");
    await devices.openByAddress(book);
    await devices.goToPage("3");

    devices.libraryNetwork("refuses");
    await devices.backToHome(book);
    expect(await bar(devices, book)).toBe("width: 38%;");
    await expectTheSameFromTheServer(devices, baseURL, book);
  });

  for (const { read, other } of [
    { read: "original", other: "copy" },
    { read: "copy", other: "original" },
  ]) {
    it(`keeps the page of the ${other} when an earlier one of the ${read} is sent after it`, async ({
      devices,
      baseURL,
    }) => {
      await devices.setPhoneClock(-30);
      const { book, copy } = await withCopy(devices, read === "original" ? "pdf" : "epub");
      const [here, elsewhere] = read === "original" ? [book, copy] : [copy, book];
      await devices.openByAddress(here);
      await devices.settledPage();
      devices.libraryNetwork("refuses");
      await devices.goToPage("3");
      await devices.readElsewhere(elsewhere, "epubcfi(/6/2!/4/2)");

      await sendTheWaitingPageAfterTheList(devices, book, "width: 50%;");
      expect(await devices.placeOnServer(here)).toBe("3");
      expect(await bar(devices, book)).toBe("width: 50%;");
      await expectTheSameFromTheServer(devices, baseURL, book);
    });
  }

  it("has the later of two pages of the copy when the phone's clock is behind", async ({ devices, baseURL }) => {
    await devices.setPhoneClock(-30);
    const { book, copy } = await withCopy(devices, "epub");
    await devices.openByAddress(copy);
    await devices.goToPage("3");
    const earlier = await nextBar(devices, baseURL, book);
    devices.libraryNetwork("refuses");
    await devices.goToPage("6");

    // The server keeps the time of the page before for this one, so the row and the answer have the same.
    await sendTheWaitingPageAfterTheList(devices, book, earlier);
    expect(await bar(devices, book)).not.toBe(earlier);
    await expectTheSameFromTheServer(devices, baseURL, book);
  });
});

test.describe("a book without a converted copy", () => {
  it("goes on at its own page, turned right after it opened with the phone's clock behind", async ({ devices }) => {
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.readElsewhere(book, "2");
    await devices.openByAddress(book);
    await devices.goToPage("5");
    expect(await devices.placeOnServer(book)).toBe("5");
  });

  for (const format of ["pdf", "epub"] as const) {
    it(`gives way to a page of its ${format} that was turned on another device while it opened`, async ({
      devices,
    }) => {
      const { phone } = devices;
      await devices.setPhoneClock(-30);
      const book = await devices.upload(format);
      await devices.openByAddress(book);
      await devices.turnPages(1);
      const early = await devices.placeOnServer(book);
      await devices.turnPages(3);
      const late = await devices.placeOnServer(book);
      if (early === null || late === null) throw new Error("the page turns weren't saved");
      expect(late).not.toBe(early);
      await devices.readElsewhere(book, early);

      let letGo = () => undefined as void;
      const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
      await phone.route("**/progress", async (route) => {
        await isLetGo;
        await route.fallback();
      });
      devices.writes.length = 0;
      await devices.openByAddress(book);
      await expect.poll(() => devices.writes, "it says that it was opened").not.toHaveLength(0);
      await devices.readElsewhere(book, late);
      letGo();
      await devices.settledPage();
      expect(await devices.placeOnServer(book)).toBe(late);
    });
  }

  it("keeps the time it was read last when it is only opened with the phone's clock behind, until a page is turned", async ({
    devices,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("no base URL");
    const { phone } = devices;
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.readElsewhere(book, "2", undefined, 10);
    const lastReadAt = async () =>
      (await apiJson<{ lastReadAt: string }>(phone, baseURL, `/library/${book.id}`)).lastReadAt;
    const before = await lastReadAt();

    await devices.openByAddress(book);
    expect(await devices.settledPage()).toBe("2");
    expect(devices.writes, "it says that it was opened").toHaveLength(1);
    expect(await lastReadAt()).toBe(before);

    await devices.goToPage("3");
    expect(Date.parse(await lastReadAt()), "a page turn counts as read now").toBeGreaterThan(Date.parse(before));
  });
});

test.describe("a downloaded book opened by its address", () => {
  it("shows the page last read on another device, and the server keeps that page", async ({ devices }) => {
    const book = await devices.upload("pdf");
    await devices.download(book);
    await devices.openFromHome(book);
    expect(await devices.turnPages(2)).toBe("3");
    await devices.readElsewhere(book, "7");

    await devices.openByAddress(book);
    expect(await devices.settledPage()).toBe("7");
    expect(await devices.placeOnServer(book)).toBe("7");
  });

  for (const format of ["pdf", "epub"] as const) {
    it(`keeps a page of a ${format} that was turned right after it opened without a network`, async ({ devices }) => {
      const { phone } = devices;
      const book = await devices.upload(format);
      await devices.download(book);
      await devices.openFromHome(book);
      const before = await devices.turnPages(1);

      devices.libraryNetwork("refuses");
      await devices.openByAddress(book);
      await expect(pageField(phone)).toHaveValue(before);
      const turned = await devices.turnPages(1);
      await devices.openByAddress(book);
      expect(await devices.settledPage()).toBe(turned);
    });
  }

  for (const [format, network] of [
    ["pdf", "refuses"],
    ["pdf", "is silent"],
    ["epub", "is silent"],
  ] as const) {
    it(`opens a ${format} at the phone's page when the server ${network}, and sends it after a page turn`, async ({
      devices,
    }) => {
      const book = await devices.upload(format);
      await devices.download(book);
      await devices.openFromHome(book);
      await devices.turnPages(1);
      const elsewhere = await devices.placeOnServer(book);
      if (elsewhere === null) throw new Error("the first page turn wasn't saved");
      const ownPage = await devices.turnPages(2);
      const ownPlace = await devices.placeOnServer(book);
      expect(ownPlace).not.toBe(elsewhere);
      const usual = Math.max(await devices.openByAddress(book), await devices.openByAddress(book));
      await devices.settledPage();
      await devices.readElsewhere(book, elsewhere);

      devices.libraryNetwork(network);
      const alone = await devices.openByAddress(book);
      expect(alone, "it waits two seconds at most").toBeLessThan(usual + SERVER_WAIT_MS + ROOM_MS);

      devices.writes.length = 0;
      devices.libraryNetwork("works");
      expect(await devices.settledPage()).toBe(ownPage);
      expect(devices.writes, "nothing is sent before a page turn").toEqual([]);
      expect(await devices.placeOnServer(book)).toBe(elsewhere);

      await devices.turnPages(1);
      expect(devices.writes).toHaveLength(1);
      const turned = await devices.placeOnServer(book);
      expect(turned).not.toBe(elsewhere);
      expect(turned).not.toBe(ownPlace);
    });
  }
});

test.describe("a page that is left by, with a count of its own", () => {
  interface Sent {
    locator?: string;
    device?: string;
    turn?: number;
  }
  const sentBy = (devices: Devices): Sent[] => devices.writes.map((body) => JSON.parse(body || "{}") as Sent);

  /** No place is kept in this browser until it is let go: a transaction that stays open is before every other one. */
  async function holdTheKeeping(phone: Page): Promise<{ letGo: () => Promise<void> }> {
    await phone.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("ebook-reader:offline");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const store = db.transaction("profile-progress", "readwrite").objectStore("profile-progress");
      const held = window as unknown as { isLetGo?: boolean };
      held.isLetGo = false;
      const stayOpen = () => {
        store.get("none").onsuccess = () => {
          if (held.isLetGo) db.close();
          else stayOpen();
        };
      };
      stayOpen();
    });
    return { letGo: () => phone.evaluate(() => void ((window as unknown as { isLetGo: boolean }).isLetGo = true)) };
  }

  async function leaveBy(devices: Devices, page: string): Promise<void> {
    await pageField(devices.phone).fill(page);
    await devices.phone.keyboard.press("Enter");
    await expect(pageField(devices.phone)).toHaveValue(page);
    await devices.phone.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  }

  it("stays when it is the second one left before the first is kept, and an earlier page turn arrives last", async ({
    devices,
  }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.openByAddress(book);
    await devices.settledPage();

    let letGo = () => undefined as void;
    const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
    const isPage = (body: string | null, page: string) => (JSON.parse(body ?? "{}") as Sent).locator === page;
    await phone.route("**/progress", async (route) => {
      if (isPage(route.request().postData(), "2")) await isLetGo;
      await route.fallback();
    });
    await devices.goToPage("2");
    const keeping = await holdTheKeeping(phone);
    await leaveBy(devices, "3");
    await leaveBy(devices, "4");
    await expect.poll(() => devices.placeOnServer(book), "both are sent at once").toBe("4");
    await keeping.letGo();

    const answered = phone.waitForResponse((answer) => isPage(answer.request().postData(), "2"));
    letGo();
    await answered;
    expect(await devices.placeOnServer(book)).toBe("4");
    const [first, second] = sentBy(devices).slice(-2);
    expect([first?.locator, second?.locator]).toEqual(["3", "4"]);
    expect(first?.turn).toBeGreaterThan(0);
    expect(second?.turn).toBeGreaterThan(first?.turn ?? Infinity);
  });

  it("goes without a count and without the browser's id once the eight that were held back are used up", async ({
    devices,
  }) => {
    const book = await devices.upload("pdf");
    await devices.openByAddress(book);
    await devices.settledPage();
    await holdTheKeeping(devices.phone);
    const pages = ["2", "3", "4", "5", "6", "7", "8", "7", "6"];
    for (const page of pages) {
      await leaveBy(devices, page);
      await expect.poll(() => devices.placeOnServer(book), `page ${page} is taken`).toBe(page);
    }
    const sent = sentBy(devices).slice(-pages.length);
    const turns = sent.map(({ turn }) => turn);
    const first = turns[0] ?? NaN;
    expect(turns).toEqual([...Array.from({ length: 8 }, (_, i) => first + i), undefined]);
    expect(sent.at(-1)).not.toHaveProperty("device");
  });

  it("never has the count of a page that another tab of the browser left by", async ({ devices }) => {
    const tab = await devices.anotherTab();
    const books = [await devices.upload("pdf"), await devices.upload("pdf")] as const;
    await devices.openByAddress(books[0]);
    await tab.openByAddress(books[1]);
    await devices.settledPage();
    await tab.settledPage();
    await devices.goToPage("2");
    await tab.goToPage("2");
    const keeping = await holdTheKeeping(devices.phone);
    for (const page of ["3", "4", "5"]) {
      await leaveBy(devices, page);
      await leaveBy(tab, page);
    }
    await keeping.letGo();
    await devices.goToPage("6");
    await tab.goToPage("6");

    const sent = [...sentBy(devices), ...sentBy(tab)];
    expect(sent.filter(({ locator }) => locator === "5")).toHaveLength(2);
    expect(new Set(sent.map(({ device }) => device)).size, "it is one browser").toBe(1);
    const turns = sent.map(({ turn }) => turn);
    expect(turns).not.toContain(undefined);
    expect(new Set(turns).size, turns.join(" ")).toBe(turns.length);
  });

  it("goes up from each page turn to the next, whichever way the book is left", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.openByAddress(book);
    await devices.settledPage();
    const [byClosing, byHiding, byGoingHome] = ["5", "3", "7"] as const;
    for (const page of ["2", "3", "4"]) await devices.goToPage(page);
    await leaveBy(devices, byClosing);
    for (const page of ["6", "4"]) await devices.goToPage(page);
    await pageField(phone).fill(byHiding);
    await phone.keyboard.press("Enter");
    await expect(pageField(phone)).toHaveValue(byHiding);
    await phone.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      Reflect.deleteProperty(document, "visibilityState");
    });
    for (const page of ["2", "8"]) await devices.goToPage(page);
    await pageField(phone).fill(byGoingHome);
    await phone.keyboard.press("Enter");
    await expect(pageField(phone)).toHaveValue(byGoingHome);
    await devices.backToHome(book);
    await expect.poll(() => devices.placeOnServer(book)).toBe(byGoingHome);

    const sent = sentBy(devices);
    expect(sent.map(({ locator }) => locator)).toEqual(["1", "2", "3", "4", "5", "6", "4", "3", "2", "8", "7"]);
    const turns = sent.map(({ turn }) => turn ?? 0);
    expect(turns).toEqual([...new Set(turns)].sort((a, b) => a - b));
    expect(turns[0]).toBeGreaterThan(0);
  });
});
