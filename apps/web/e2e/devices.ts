import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import type { Locator, Page } from "@playwright/test";

import { apiJson, expect, signIn, test } from "./fixtures";

export interface Book {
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

interface Conversion {
  convertedTo: string | null;
  convertStatus: string;
  convertError: string | null;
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
export const PAST_THE_DEBOUNCE_MS = 2000;

export function pageField(page: Page): Locator {
  return page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
}

// The phone is the page. The other device is a write to the API, which counts as read now, like every page turned
// with a network.
export class Devices {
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

  /**
   * The phone's clock is that far from the server's, and doesn't go back by itself. So who read last doesn't hang on the clock of
   * the machine that runs this. From the next page that is loaded.
   */
  async setPhoneClock(minutes: number): Promise<void> {
    await this.phone.addInitScript((off) => {
      const now = Date.now;
      Date.now = () => {
        const time = Math.max(now() + off, Number(localStorage.getItem("e2e-clock")) + 1);
        localStorage.setItem("e2e-clock", String(time));
        return time - Number(localStorage.getItem("e2e-clock-back"));
      };
    }, minutes * 60_000);
  }

  /** Somebody sets the clock back, at once. After `setPhoneClock`, and while a page is loaded. */
  async turnPhoneClockBack(minutes: number): Promise<void> {
    await this.phone.evaluate((back) => localStorage.setItem("e2e-clock-back", String(back)), minutes * 60_000);
  }

  libraryNetwork(network: Network): void {
    this.network = network;
  }

  /** The first answer from that address is the one the server gives when it is asked, and it comes when it is let go. */
  async holdFirstAnswer(address: string | RegExp): Promise<{ asked: () => number; letGo: () => void }> {
    let asked = 0;
    let letGo = () => undefined as void;
    const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
    await this.phone.route(address, async (route) => {
      asked += 1;
      if (asked > 1) return route.fallback();
      const response = await route.fetch();
      await isLetGo;
      return route.fulfill({ response });
    });
    return { asked: () => asked, letGo };
  }

  /** In the same browser, so it has the same copies and the same places. Its network is its own. */
  async anotherTab(): Promise<Devices> {
    const tab = new Devices(await this.phone.context().newPage(), this.baseURL);
    await tab.start();
    return tab;
  }

  /** While Home or a book is on the screen. */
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

  async upload(format: Format, content?: Buffer): Promise<Book> {
    const { file, mimeType } = FILES[format];
    const buffer = content ?? readFileSync(new URL(file, import.meta.url));
    const answer = await this.phone.context().request.post(this.api("/library"), {
      headers: this.headers,
      multipart: { file: { name: file, mimeType, buffer } },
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

  async publishAgain(projectId: string, edition: string, sheets = 6): Promise<Book> {
    const request = this.phone.context().request;
    const pages = Array.from({ length: sheets }, (_, i) => `${edition} edition, sheet ${i + 1}.`).join("\n\\newpage\n");
    const written = await request.put(this.api(`/latex/${projectId}/files/main.tex`), {
      headers: { ...this.headers, "Content-Type": "text/plain; charset=utf-8" },
      data: `\\documentclass{article}\n\\begin{document}\n${pages}\n\\end{document}\n`,
    });
    expect(written.ok(), "main.tex is written").toBe(true);
    // An account compiles one project at a time, and a spec beside this one may be at it.
    let answer = await request.post(this.api(`/latex/${projectId}/publish`), { headers: this.headers });
    await expect(async () => {
      if (answer.status() === 409)
        answer = await request.post(this.api(`/latex/${projectId}/publish`), { headers: this.headers });
      expect(answer.ok(), "the project is saved to the gallery").toBe(true);
    }).toPass({ timeout: 20_000 });
    return ((await answer.json()) as { book: Book }).book;
  }

  async deleteVersion(book: Book, versionId: string): Promise<void> {
    const url = this.api(`/library/${book.id}/versions/${versionId}`);
    const answer = await this.phone.context().request.delete(url, { headers: this.headers });
    expect(answer.ok(), "the version is deleted").toBe(true);
  }

  async remove(book: Book): Promise<void> {
    const url = this.api(`/library/${book.id}`);
    const answer = await this.phone.context().request.delete(url, { headers: this.headers });
    expect(answer.ok(), "the book is removed").toBe(true);
  }

  async versionsOf(book: Book): Promise<Versions> {
    return apiJson<Versions>(this.phone, this.baseURL, `/library/${book.id}/versions`);
  }

  async clear(): Promise<void> {
    const { headers } = this;
    for (const id of this.made) await this.phone.context().request.delete(this.api(`/library/${id}`), { headers });
    for (const id of this.projects) await this.phone.context().request.delete(this.api(`/latex/${id}`), { headers });
  }

  /** Really converts it, which needs Calibre on the server. Resolves to the copy's id. */
  async convert(book: Book): Promise<string> {
    const started = await this.phone.context().request.post(this.api(`/library/${book.id}/convert`), {
      headers: this.headers,
    });
    expect(started.ok(), "the conversion starts").toBe(true);
    const status = async () => (await this.conversionOf(book)).convertStatus;
    await expect.poll(status, { timeout: 60_000 }).not.toBe("running");
    const { convertedTo, convertStatus, convertError } = await this.conversionOf(book);
    if (!convertedTo) throw new Error(`the conversion ended ${convertStatus}: ${convertError}`);
    return convertedTo;
  }

  async conversionOf(book: Book): Promise<Conversion> {
    return apiJson<Conversion>(this.phone, this.baseURL, `/library/${book.id}`);
  }

  /** The two become a book and its converted copy in what the phone hears. The list hides a copy. */
  async pair(book: Book, copy: Book): Promise<void> {
    await this.phone.route(/\/atrium-api\/library(\/[^/]+)?(\?.*)?$/, async (route) => {
      const answer = await route.fetch();
      const paired = (row: Book): Book => {
        if (row.id === book.id) return { ...row, convertedTo: copy.id, convertStatus: "ready" } as Book;
        return row.id === copy.id ? ({ ...row, convertedFrom: book.id } as Book) : row;
      };
      const body = (await answer.json()) as Book | Book[];
      const json = Array.isArray(body) ? body.filter((row) => row.id !== copy.id).map(paired) : paired(body);
      await route.fulfill({ response: answer, json });
    });
  }

  async readElsewhere(book: Book, locator: string, versionId?: string, minutesAgo = 0): Promise<void> {
    const readAt = minutesAgo > 0 ? new Date(Date.now() - minutesAgo * 60_000).toISOString() : undefined;
    const answer = await this.phone.context().request.patch(this.api(`/library/${book.id}/progress`), {
      headers: this.headers,
      data: { progress: 0.5, locator, versionId, readAt },
    });
    expect(answer.ok(), "the other device saves its place").toBe(true);
  }

  async placeOnServer(book: Book): Promise<string | null> {
    return (await apiJson<Book>(this.phone, this.baseURL, `/library/${book.id}`)).locator;
  }

  async download(book: Book): Promise<void> {
    await this.phone.goto("");
    await this.saveForOffline(book);
  }

  /** While Home is on the screen. */
  async saveForOffline(book: Book): Promise<void> {
    await this.phone.getByRole("button", { name: `Save ${book.title} for offline reading` }).click();
    await expect(this.phone.getByRole("button", { name: `Remove ${book.title} from offline downloads` })).toBeVisible();
  }

  /** Copies from before 2026-12-23 don't say which file they are. */
  async forgetWhichFileTheCopyIs(book: Book): Promise<void> {
    await this.phone.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("ebook-reader:offline");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const store = db.transaction("books", "readwrite").objectStore("books");
      const row = await new Promise<Record<string, unknown>>((resolve) => {
        const request = store.get(id);
        request.onsuccess = () => resolve(request.result);
      });
      if (!row.etag && !row.versionId) throw new Error("the copy already doesn't say which file it is");
      delete row.etag;
      delete row.versionId;
      store.put(row);
      await new Promise((resolve) => (store.transaction.oncomplete = resolve));
      db.close();
    }, book.id);
  }

  async goToPage(page: string): Promise<void> {
    await pageField(this.phone).fill(page);
    await this.phone.keyboard.press("Enter");
    await expect(pageField(this.phone)).toHaveValue(page);
    await this.phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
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

  async chooseVersion(no: number): Promise<void> {
    await this.phone.keyboard.press("Shift");
    await this.phone.getByRole("button", { name: "Choose a version" }).click();
    await this.phone.getByRole("button", { name: new RegExp(`^Version ${no}`) }).click();
  }

  /** From the converted EPUB that is open, by the button in its popover. */
  async showOriginal(): Promise<void> {
    const name = "Show original PDF";
    await this.phone.keyboard.press("Shift");
    await this.phone.getByRole("button", { name }).click();
    await this.phone.getByRole("dialog", { name }).getByRole("button", { name }).click();
    // The copy stays on the screen until the PDF is there.
    await expect(this.phone.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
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

export const it = test.extend<{ devices: Devices }>({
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
