import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import type { Locator, Page } from "@playwright/test";

import { apiJson, expect, signIn, test } from "./fixtures";

interface Book {
  id: string;
  title: string;
  progress: number;
  locator: string | null;
  /** Of a document published by LaTeX. */
  projectId?: string;
}

interface Versions {
  versions: { id: string; versionNo: number }[];
  currentVersionId: string | null;
}

type Network = "works" | "refuses" | "is silent";
type Format = "pdf" | "epub";

const FILES: Record<Format, { file: string; mimeType: string }> = {
  pdf: { file: "progress-walk.pdf", mimeType: "application/pdf" },
  epub: { file: "progress-walk.epub", mimeType: "application/epub+zip" },
};
const NO_DETAILS = {
  source: "openlibrary",
  sourceId: "none",
  author: null,
  series: null,
  seriesIndex: null,
  year: null,
  coverRef: null,
};
const PAST_THE_DEBOUNCE_MS = 2000;
const SERVER_WAIT_MS = 2000;
const ROOM_MS = 900;

test.describe.configure({ timeout: 90_000 });

function pageField(page: Page): Locator {
  return page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
}

// The phone is the page. The other device is a write to the API, which counts as read now, like every page turned
// with a network.
class Devices {
  readonly phone: Page;
  readonly writes: string[] = [];
  private readonly baseURL: string;
  private readonly made: string[] = [];
  private readonly projects: string[] = [];
  private network: Network = "works";

  constructor(phone: Page, baseURL: string) {
    this.phone = phone;
    this.baseURL = baseURL;
  }

  async start(): Promise<void> {
    this.phone.on("request", (request) => {
      if (request.method() === "PATCH") this.writes.push(request.postData() ?? "");
    });
    await this.phone.route("**/atrium-api/library**", async (route) => {
      if (this.network === "works") await route.fallback();
      else if (this.network === "refuses") await route.abort();
    });
  }

  libraryNetwork(network: Network): void {
    this.network = network;
  }

  /** While Home is on the screen. */
  async networkComesBack(): Promise<void> {
    this.network = "works";
    await this.phone.evaluate(() => window.dispatchEvent(new Event("online")));
    await this.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  }

  private api(path: string): string {
    return `${process.env.E2E_API_URL ?? new URL("/atrium-api", this.baseURL).toString()}${path}`;
  }

  private get headers(): Record<string, string> {
    return { Origin: new URL(this.baseURL).origin };
  }

  async upload(format: Format): Promise<Book> {
    const { file, mimeType } = FILES[format];
    const answer = await this.phone.context().request.post(this.api("/library"), {
      headers: this.headers,
      multipart: { file: { name: file, mimeType, buffer: readFileSync(new URL(file, import.meta.url)) } },
    });
    expect(answer.ok(), `${file} uploads`).toBe(true);
    const { id } = (await answer.json()) as Book;
    this.made.push(id);

    // Specs that run beside this one use the same files, and remove what has the same title.
    const title = `Two devices ${id.slice(0, 8)}`;
    const named = await this.phone.context().request.post(this.api(`/library/${id}/lookup`), {
      headers: this.headers,
      data: { candidate: { ...NO_DETAILS, title }, fields: { title: true } },
    });
    expect(named.ok(), "the book gets a title of its own").toBe(true);
    return (await named.json()) as Book;
  }

  /** A new LaTeX project, saved to the gallery once for each edition, six pages each. */
  async publish(...editions: string[]): Promise<Book> {
    const request = this.phone.context().request;
    const { headers } = this;
    const title = `Document ${randomUUID().slice(0, 8)}`;
    const created = await request.post(this.api("/latex"), { headers, data: { title } });
    expect(created.ok(), "the project is made").toBe(true);
    const { id: projectId } = (await created.json()) as { id: string };
    this.projects.push(projectId);
    let book: Book | undefined;
    for (const edition of editions) book = await this.publishAgain(projectId, edition);
    if (!book) throw new Error("nothing was published");
    this.made.push(book.id);
    return { ...book, projectId };
  }

  async publishAgain(projectId: string, edition: string): Promise<Book> {
    const request = this.phone.context().request;
    const pages = Array.from({ length: 6 }, (_, i) => `${edition} edition, sheet ${i + 1}.`).join("\n\\newpage\n");
    const written = await request.put(this.api(`/latex/${projectId}/files/main.tex`), {
      headers: { ...this.headers, "Content-Type": "text/plain; charset=utf-8" },
      data: `\\documentclass{article}\n\\begin{document}\n${pages}\n\\end{document}\n`,
    });
    expect(written.ok(), "main.tex is written").toBe(true);
    const published = await request.post(this.api(`/latex/${projectId}/publish`), { headers: this.headers });
    expect(published.ok(), "the project is saved to the gallery").toBe(true);
    return ((await published.json()) as { book: Book }).book;
  }

  async versionsOf(book: Book): Promise<Versions> {
    return apiJson<Versions>(this.phone, this.baseURL, `/library/${book.id}/versions`);
  }

  async clear(): Promise<void> {
    const { headers } = this;
    for (const id of this.made) await this.phone.context().request.delete(this.api(`/library/${id}`), { headers });
    for (const id of this.projects) await this.phone.context().request.delete(this.api(`/latex/${id}`), { headers });
  }

  async readElsewhere(book: Book, locator: string, versionId?: string): Promise<void> {
    const answer = await this.phone.context().request.patch(this.api(`/library/${book.id}/progress`), {
      headers: this.headers,
      data: { progress: 0.5, locator, versionId },
    });
    expect(answer.ok(), "the other device saves its place").toBe(true);
  }

  async placeOnServer(book: Book): Promise<string | null> {
    return (await apiJson<Book>(this.phone, this.baseURL, `/library/${book.id}`)).locator;
  }

  async download(book: Book): Promise<void> {
    await this.phone.goto("");
    await this.phone.getByRole("button", { name: `Save ${book.title} for offline reading` }).click();
    await expect(this.phone.getByRole("button", { name: `Remove ${book.title} from offline downloads` })).toBeVisible();
  }

  async openFromHome(book: Book): Promise<void> {
    await this.phone
      .getByRole("button", { name: `Open ${book.title}` })
      .first()
      .click();
    await expect(pageField(this.phone)).toBeVisible({ timeout: 20_000 });
  }

  /** Resolves to the milliseconds it took. */
  async openByAddress(book: Book): Promise<number> {
    const start = performance.now();
    await this.phone.goto(`read?book=${book.id}`);
    await expect(pageField(this.phone)).toBeVisible({ timeout: 20_000 });
    return performance.now() - start;
  }

  async turnPages(count: number): Promise<string> {
    const field = pageField(this.phone);
    for (let i = 0; i < count; i++) {
      const before = await field.inputValue();
      await this.phone.keyboard.press("ArrowRight");
      await expect(field).not.toHaveValue(before);
    }
    await this.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    return field.inputValue();
  }

  async backToHome(book: Book): Promise<void> {
    await this.phone.keyboard.press("Shift");
    await this.phone.getByRole("button", { name: "Back to library" }).click();
    await expect(this.phone.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
  }

  // The page the phone shows, once it had the time to write over the server's.
  async settledPage(): Promise<string> {
    await this.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    return pageField(this.phone).inputValue();
  }
}

const it = test.extend<{ devices: Devices }>({
  devices: async ({ page, baseURL }, use) => {
    if (!baseURL) throw new Error("no base URL");
    await signIn(page, baseURL);
    const devices = new Devices(page, baseURL);
    await devices.start();
    await use(devices);
    await page.context().setOffline(false);
    await devices.clear();
  },
});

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

  it("is sent before the book asks for its place, when Home didn't open in between", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.download(book);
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

  it("isn't lost when the book has a converted copy", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const copy = await devices.upload("epub");
    await devices.download(book);
    await devices.openFromHome(book);
    await devices.readElsewhere(book, "7");
    devices.libraryNetwork("refuses");
    expect(await devices.turnPages(2)).toBe("3");

    // The two become a pair in what the phone hears, and what it sends takes longer than what it asks for.
    await phone.route(/\/atrium-api\/library(\/[^/]+)?(\?.*)?$/, async (route) => {
      const answer = await route.fetch();
      const paired = (row: Book): Book =>
        row.id === book.id
          ? ({ ...row, convertedTo: copy.id } as Book)
          : row.id === copy.id
            ? ({ ...row, convertedFrom: book.id } as Book)
            : row;
      const body = (await answer.json()) as Book | Book[];
      await route.fulfill({ response: answer, json: Array.isArray(body) ? body.map(paired) : paired(body) });
    });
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
