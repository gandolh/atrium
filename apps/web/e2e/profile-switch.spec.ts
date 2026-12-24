import { readFileSync } from "node:fs";

import type { BrowserContext, Locator, Page, Route } from "@playwright/test";

import { expect as expectSoon, signIn, test } from "./fixtures";

// Two people share one browser. What is on the screen, what is written and whom the server answers for have to be the
// same person, also after a day without use and with a second tab.

const expect = expectSoon.configure({ timeout: 20_000 });
test.describe.configure({ timeout: 90_000 });

const PAST_THE_DEBOUNCE_MS = 2500;
const HOUR_MS = 60 * 60 * 1000;
const MAIN = "\\documentclass{article}\n\\begin{document}\nThe paragraph.\n\\end{document}\n";

interface Profile {
  id: string;
  name: string;
  isDefault: boolean;
}

interface Place {
  progress: number;
  locator: string | null;
}

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

declare global {
  interface Window {
    writesFail: boolean;
    sentForAnother: string[];
  }
}

class Home {
  readonly ana: Profile;
  readonly bogdan: Profile;
  private readonly context: BrowserContext;
  private readonly baseURL: string;
  private readonly made: string[] = [];

  constructor(context: BrowserContext, baseURL: string, ana: Profile, bogdan: Profile) {
    this.context = context;
    this.baseURL = baseURL;
    this.ana = ana;
    this.bogdan = bogdan;
  }

  private get headers(): Record<string, string> {
    return { Origin: new URL(this.baseURL).origin };
  }

  async send<T>(method: "POST" | "PATCH" | "DELETE" | "GET", path: string, data?: unknown): Promise<T> {
    const answer = await this.context.request.fetch(api(this.baseURL, path), { method, headers: this.headers, data });
    expect(answer.ok(), `${method} ${path}`).toBe(true);
    return (answer.status() === 204 ? undefined : await answer.json()) as T;
  }

  async make(kind: "/notes" | "/latex", title: string): Promise<string> {
    const { id } = await this.send<{ id: string }>("POST", kind, { title });
    this.made.push(`${kind}/${id}`);
    return id;
  }

  // Other specs may be using the account at the same time, so only what this one made goes.
  async clear(): Promise<void> {
    for (const profile of [this.bogdan, this.ana]) {
      await this.serverAnswersFor(profile);
      for (const path of this.made) {
        await this.context.request.delete(api(this.baseURL, path), { headers: this.headers });
      }
    }
    await this.send("DELETE", `/profiles/${this.bogdan.id}`);
  }

  async serverAnswersFor(profile: Profile): Promise<void> {
    await this.send("POST", `/profiles/${profile.id}/activate`);
  }

  async hasNote(profile: Profile, title: string): Promise<boolean> {
    await this.serverAnswersFor(profile);
    const note = (await this.send<{ id: string; title: string }[]>("GET", "/notes")).find((n) => n.title === title);
    if (note) this.made.push(`/notes/${note.id}`);
    return note !== undefined;
  }

  async placeOf(profile: Profile, bookId: string): Promise<Place> {
    await this.serverAnswersFor(profile);
    const { progress, locator } = await this.send<Place>("GET", `/library/${bookId}`);
    return { progress, locator };
  }

  async upload(name: string, mimeType: string, buffer: Buffer): Promise<{ id: string; title: string }> {
    const answer = await this.context.request.post(api(this.baseURL, "/library"), {
      headers: this.headers,
      multipart: { file: { name, mimeType, buffer } },
    });
    expect(answer.ok(), `${name} uploads`).toBe(true);
    const book = (await answer.json()) as { id: string; title: string };
    this.made.push(`/library/${book.id}`);
    return book;
  }

  async writeMain(projectId: string, text = MAIN): Promise<void> {
    const answer = await this.context.request.put(api(this.baseURL, `/latex/${projectId}/files/main.tex`), {
      headers: { ...this.headers, "Content-Type": "text/plain; charset=utf-8" },
      data: text,
    });
    expect(answer.ok(), "main.tex is written").toBe(true);
  }

  async remember(profile: Profile, hoursAgo: number): Promise<void> {
    const page = await this.context.newPage();
    await page.goto("pwa-192x192.png");
    await page.evaluate(
      ([id, at]) => {
        localStorage.setItem("ebook-reader.profile", id ?? "");
        localStorage.setItem("ebook-reader.profile-activity", at ?? "");
      },
      [profile.id, String(Date.now() - hoursAgo * HOUR_MS)],
    );
    await page.close();
  }

  async tab(path: string): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(path);
    return page;
  }
}

const it = test.extend<{ home: Home }>({
  home: async ({ page, baseURL }, use) => {
    if (!baseURL) throw new Error("no base URL");
    await signIn(page, baseURL);
    const context = page.context();
    const request = context.request;
    const headers = { Origin: new URL(baseURL).origin };
    const profiles = (await (await request.get(api(baseURL, "/profiles"))).json()) as Profile[];
    const ana = profiles.find((p) => p.isDefault);
    if (!ana) throw new Error("the scratch account has no default profile");
    const made = await request.post(api(baseURL, "/profiles"), { headers, data: { name: "Bogdan", color: "sky" } });
    expect(made.ok(), `Bogdan's profile is made: ${await made.text()}`).toBe(true);
    const home = new Home(context, baseURL, ana, (await made.json()) as Profile);
    await use(home);
    for (const tab of context.pages()) await tab.close();
    await home.clear();
  },
});

function picker(page: Page): Locator {
  return page.getByRole("group", { name: "Profiles" });
}

function rail(page: Page): Locator {
  return page.getByRole("button", { name: /^(Default|Bogdan)$/ });
}

async function switchTo(page: Page, profile: Profile): Promise<void> {
  await rail(page).click();
  await page.getByRole("menuitemradio", { name: profile.name }).click();
  await expect(rail(page)).toHaveText(profile.name);
}

function pageField(page: Page): Locator {
  return page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
}

function banner(page: Page): Locator {
  return page.getByRole("region", { name: "Recovered unsaved changes" });
}

function noteTitle(page: Page): Locator {
  return page.getByRole("textbox", { name: "Note title" });
}

function source(page: Page): Locator {
  return page.getByRole("textbox", { name: "main.tex source" });
}

// In the page and not with `page.route`: a save that a page sends while it closes slips past that.
async function watch(page: Page, id: string, owner: Profile): Promise<void> {
  await page.evaluate(
    ([documentId = "", ownerId]) => {
      const send = window.fetch;
      window.writesFail = true;
      window.sentForAnother = [];
      window.fetch = (input, init) => {
        const method = init?.method ?? "GET";
        const isForAnother = localStorage.getItem("ebook-reader.profile") !== ownerId;
        if (isForAnother && String(input).includes(documentId))
          window.sentForAnother.push(`${method} ${String(input)}`);
        return window.writesFail && ["PATCH", "PUT"].includes(method)
          ? Promise.reject(new TypeError("Failed to fetch"))
          : send(input, init);
      };
    },
    [id, owner.id],
  );
}

async function writesWork(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.writesFail = false;
    window.dispatchEvent(new Event("focus"));
  });
}

// 26 ms of silence a frame.
function silentMp3(seconds: number): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return Buffer.concat(Array.from({ length: Math.ceil(seconds * 38.28) }, () => frame));
}

const PDF = readFileSync(new URL("progress-walk.pdf", import.meta.url));

it.describe("after a day without use", () => {
  it("picking the marked profile shows and saves its notes", async ({ home }) => {
    await home.serverAnswersFor(home.ana);
    await home.make("/notes", "Ana's note");
    await home.serverAnswersFor(home.bogdan);
    await home.make("/notes", "Bogdan's note");
    await home.remember(home.bogdan, 25);

    const tab = await home.tab("notes");
    await picker(tab).getByRole("button", { name: home.ana.name }).click();
    await expect(tab.getByRole("button", { name: "Open Ana's note" })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Open Bogdan's note" })).toHaveCount(0);
    await tab.getByRole("button", { name: "New note" }).first().click();
    await noteTitle(tab).fill("Written after the pick");
    await expect(tab.getByRole("button", { name: /^Saved/ })).toBeVisible();

    expect(await home.hasNote(home.ana, "Written after the pick"), "the new note is Ana's").toBe(true);
    expect(await home.hasNote(home.bogdan, "Written after the pick"), "and not Bogdan's").toBe(false);
  });

  it("a refused pick says so and stays on the picker", async ({ home }) => {
    await home.serverAnswersFor(home.bogdan);
    await home.remember(home.bogdan, 25);
    const tab = await home.tab("notes");
    await tab.route("**/activate", (route) => route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }));
    await picker(tab).getByRole("button", { name: home.ana.name }).click();
    await expect(tab.getByRole("alert")).toHaveText("Couldn't switch profiles. Check your connection and try again.");
    await expect(picker(tab)).toBeVisible();
  });

  it("without network the marked profile opens a downloaded book, and the server hears of it first", async ({
    home,
  }) => {
    const book = await home.upload("profile-switch.pdf", "application/pdf", PDF);
    await home.serverAnswersFor(home.bogdan);
    await home.make("/notes", "Bogdan's note");
    await home.remember(home.bogdan, 0);
    const before = await home.tab("");
    await before.getByRole("button", { name: `Save ${book.title} for offline reading` }).click();
    await expect(before.getByRole("button", { name: `Remove ${book.title} from offline downloads` })).toBeVisible();
    await before.close();

    await home.remember(home.bogdan, 25);
    const tab = await home.tab("");
    await expect(picker(tab)).toBeVisible();
    const noNetwork = (route: Route) => route.abort("internetdisconnected");
    await tab.route("**/atrium-api/**", noNetwork);
    await picker(tab).getByRole("button", { name: home.ana.name }).click();
    await tab
      .getByRole("button", { name: `Open ${book.title}` })
      .first()
      .click();
    await expect(pageField(tab)).toHaveValue("1");
    await tab.keyboard.press("ArrowRight");
    await expect(pageField(tab)).toHaveValue("2");
    await tab.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    const answered: string[] = [];
    tab.on("response", (response) => {
      const { pathname } = new URL(response.url());
      if (pathname.startsWith("/atrium-api/")) answered.push(pathname.replace("/atrium-api", ""));
    });
    await tab.unroute("**/atrium-api/**", noNetwork);
    await tab.evaluate(() => window.dispatchEvent(new Event("online")));
    await tab.goBack();
    await expect(tab.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
    await expect.poll(() => answered).toContain("/library");
    expect(answered.filter((path) => !path.startsWith("/auth/"))[0]).toBe(`/profiles/${home.ana.id}/activate`);
    await tab.waitForTimeout(PAST_THE_DEBOUNCE_MS);

    expect((await home.placeOf(home.ana, book.id)).locator).toBe("2");
    expect((await home.placeOf(home.bogdan, book.id)).locator).toBeNull();
  });
});

it.describe("the server that wasn't reached", () => {
  it("hears only the last switch from a tab that was frozen meanwhile", async ({ home }) => {
    await home.remember(home.ana, 0);
    const tab = await home.tab("");
    await expect(rail(tab)).toHaveText(home.ana.name);
    const told: string[] = [];
    tab.on("request", (request) => {
      if (request.url().endsWith("/activate")) told.push(new URL(request.url()).pathname.split("/").at(-2) ?? "");
    });
    // It wakes with both events waiting, and the store has the last one already.
    await tab.evaluate(
      ([ana, bogdan]) => {
        const key = "ebook-reader.profile";
        window.dispatchEvent(new StorageEvent("storage", { key, oldValue: ana, newValue: bogdan }));
        window.dispatchEvent(new StorageEvent("storage", { key, oldValue: bogdan, newValue: ana }));
      },
      [home.ana.id, home.bogdan.id],
    );
    await tab.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    expect(new Set(told)).toEqual(new Set([home.ana.id]));
    await expect(rail(tab)).toHaveText(home.ana.name);
  });

  it("is told by the tab that follows a switch", async ({ home }) => {
    await home.serverAnswersFor(home.ana);
    await home.make("/notes", "Ana's note");
    await home.serverAnswersFor(home.bogdan);
    await home.make("/notes", "Bogdan's note");
    await home.remember(home.bogdan, 0);
    const follower = await home.tab("notes");
    await expect(follower.getByRole("button", { name: "Open Bogdan's note" })).toBeVisible();

    await home.remember(home.bogdan, 25);
    const first = await home.tab("notes");
    await expect(picker(first)).toBeVisible();
    await first.route("**/activate", (route) => route.abort());
    await picker(first).getByRole("button", { name: home.ana.name }).click();

    await expect(rail(follower)).toHaveText(home.ana.name);
    await expect(follower.getByRole("button", { name: "Open Ana's note" })).toBeVisible();
    await expect(follower.getByRole("button", { name: "Open Bogdan's note" })).toHaveCount(0);
  });

  it("and one whose answer got lost leave the profile on the screen, with its own notes", async ({ home }) => {
    await home.serverAnswersFor(home.bogdan);
    await home.make("/notes", "Bogdan's note");
    await home.serverAnswersFor(home.ana);
    await home.make("/notes", "Ana's note");
    await home.remember(home.ana, 0);
    const tab = await home.tab("");
    await expect(rail(tab)).toHaveText(home.ana.name);

    const { promise: isLost, resolve: loseTheAnswer } = Promise.withResolvers<void>();
    await tab.route(
      `**/profiles/${home.bogdan.id}/activate`,
      async (route) => {
        await route.fetch();
        await isLost;
        await route.abort();
      },
      { times: 1 },
    );
    const asked = tab.waitForResponse((answer) => answer.url().endsWith("/atrium-api/notes"));
    await rail(tab).click();
    await tab.getByRole("menuitemradio", { name: home.bogdan.name }).click();
    await tab.waitForTimeout(500);
    await tab.getByRole("link", { name: "Notes" }).click();
    await asked;
    loseTheAnswer();

    await expect(tab.getByRole("button", { name: "Open Ana's note" })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Open Bogdan's note" })).toHaveCount(0);
    await expect(rail(tab)).toHaveText(home.ana.name);
  });
});

it.describe("a song in the dock", () => {
  async function open(tab: Page, title: string): Promise<void> {
    await tab
      .getByRole("button", { name: `Open ${title}` })
      .first()
      .click();
    await expect(tab.getByRole("button", { name: /^(Play|Pause)/ }).first()).toBeVisible();
  }

  async function playFrom(tab: Page, seconds: number): Promise<void> {
    await tab.evaluate(async (at) => {
      const audio = document.querySelector("audio");
      if (!audio) throw new Error("no audio element");
      audio.muted = true;
      audio.currentTime = at;
      await audio.play();
    }, seconds);
  }

  it("is the next person's from when they open it, and starts at their own place", async ({ home }) => {
    const song = await home.upload("silence.mp3", "audio/mpeg", silentMp3(120));
    await home.serverAnswersFor(home.ana);
    await home.remember(home.ana, 0);
    const tab = await home.tab("");
    await open(tab, song.title);
    await playFrom(tab, 60);
    await tab.waitForTimeout(1000);
    await tab.getByRole("link", { name: "Back to your library" }).click();
    await switchTo(tab, home.bogdan);
    await tab.waitForTimeout(2000);
    await open(tab, song.title);
    await tab.waitForTimeout(7000);
    await tab.close();

    const anas = Number((await home.placeOf(home.ana, song.id)).locator);
    expect(anas, "what Ana heard, up to when Bogdan opened it").toBeGreaterThan(62);
    expect(anas).toBeLessThan(100);
    const bogdans = Number((await home.placeOf(home.bogdan, song.id)).locator);
    expect(bogdans).toBeGreaterThan(4);
    expect(bogdans).toBeLessThan(30);
  });

  it("keeps its last place when the page closes before the server has heard of a switch", async ({ home }) => {
    const song = await home.upload("silence.mp3", "audio/mpeg", silentMp3(120));
    await home.serverAnswersFor(home.ana);
    await home.remember(home.ana, 0);
    const first = await home.tab("");
    await open(first, song.title);
    await playFrom(first, 20);
    await first.route("**/activate", () => undefined);
    const second = await home.tab("notes");
    await switchTo(second, home.bogdan);
    await expect(rail(second)).toHaveText(home.bogdan.name);

    const saved = first.waitForRequest((request) => request.method() === "PATCH");
    await playFrom(first, 50);
    await saved;
    await playFrom(first, 90);
    await first.close();
    await expect.poll(async () => Number((await home.placeOf(home.ana, song.id)).locator)).toBeGreaterThanOrEqual(90);
    expect(await home.placeOf(home.bogdan, song.id)).toEqual({ progress: 0, locator: null });
  });
});

it.describe("a switch in another tab", () => {
  it.beforeEach(async ({ home }) => {
    await home.serverAnswersFor(home.ana);
    await home.remember(home.ana, 0);
  });

  it("leaves an open book open, and its pages count for whoever opened it", async ({ home }) => {
    const book = await home.upload("profile-switch.pdf", "application/pdf", PDF);
    const first = await home.tab(`read?format=pdf&book=${book.id}`);
    await expect(pageField(first)).toHaveValue("1");
    const second = await home.tab("notes");
    await switchTo(second, home.bogdan);

    await first.bringToFront();
    for (let page = 2; page <= 5; page++) {
      await first.keyboard.press("ArrowRight");
      await expect(pageField(first)).toHaveValue(String(page));
    }
    await first.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    expect((await home.placeOf(home.ana, book.id)).locator).toBe("5");
    expect(await home.placeOf(home.bogdan, book.id)).toEqual({ progress: 0, locator: null });

    await first.keyboard.press("Shift");
    await first.getByRole("button", { name: "Back to library" }).click();
    await first
      .getByRole("button", { name: `Open ${book.title}` })
      .first()
      .click();
    await expect(pageField(first), "opened again, it is Bogdan's").toHaveValue("1");
  });

  for (const again of [true, false]) {
    it(`while a book opens${again ? " again" : ""} gives it to the new person, at their own page`, async ({ home }) => {
      const book = await home.upload("profile-switch.pdf", "application/pdf", PDF);
      const isOpenedBy = async (profile: Profile, locator: string) => {
        await home.serverAnswersFor(profile);
        await home.send("PATCH", `/library/${book.id}/progress`, { progress: 0.5, locator });
      };
      await isOpenedBy(home.bogdan, "4");
      await isOpenedBy(home.ana, "2");
      const tab = await home.tab("");
      const open = tab.getByRole("button", { name: `Open ${book.title}` }).first();
      if (again) {
        await open.click();
        await expect(pageField(tab)).toHaveValue("2");
        await tab.keyboard.press("Shift");
        await tab.getByRole("button", { name: "Back to library" }).click();
      }

      let asked = 0;
      await tab.route(new RegExp(`/library/${book.id}$`), async (route) => {
        asked += 1;
        if (asked > 1) await route.fallback();
      });
      await open.click();
      await expect.poll(() => asked, "Ana's place is asked for").toBe(1);
      await tab.evaluate((id) => {
        const key = "ebook-reader.profile";
        const oldValue = localStorage.getItem(key);
        localStorage.setItem(key, id);
        window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: id }));
      }, home.bogdan.id);

      await expect(pageField(tab)).toHaveValue("4");
      await tab.keyboard.press("ArrowRight");
      await expect(pageField(tab)).toHaveValue("5");
      await tab.waitForTimeout(PAST_THE_DEBOUNCE_MS);
      expect((await home.placeOf(home.bogdan, book.id)).locator).toBe("5");
      expect((await home.placeOf(home.ana, book.id)).locator).toBe("2");
    });
  }

  it("leaves another version of an open document to whoever opened it", async ({ home }) => {
    const projectId = await home.make("/latex", "Two versions");
    const sheets = ["One.", "Two.", "Three."].join("\n\\newpage\n");
    let document = { id: "", title: "" };
    for (const edition of ["First", "Second"]) {
      const text = `\\documentclass{article}\n\\begin{document}\n${edition} edition.\n${sheets}\n\\end{document}\n`;
      await home.writeMain(projectId, text);
      ({ book: document } = await home.send<{ book: typeof document }>("POST", `/latex/${projectId}/publish`));
    }
    const { id } = document;
    const first = await home.tab(`read?format=pdf&book=${id}`);
    await expect(first.getByText("Second edition.").first()).toBeVisible();
    const second = await home.tab("notes");
    await switchTo(second, home.bogdan);

    await first.bringToFront();
    await first.keyboard.press("Shift");
    await first.getByRole("button", { name: "Choose a version" }).click();
    await first.getByRole("button", { name: /^Version 1/ }).click();
    await expect(first.getByText("First edition.").first()).toBeVisible();
    await first.keyboard.press("ArrowRight");
    await expect(pageField(first)).toHaveValue("2");
    await first.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    expect((await home.placeOf(home.ana, id)).locator).toBe("2");
    expect(await home.placeOf(home.bogdan, id)).toEqual({ progress: 0, locator: null });
    await home.send("DELETE", `/library/${id}`);
  });

  it("leaves a song playing, and its place is kept for whoever started it", async ({ home }) => {
    const song = await home.upload("silence.mp3", "audio/mpeg", silentMp3(120));
    const first = await home.tab(`read?format=mp3&book=${song.id}`);
    await expect(first.getByRole("button", { name: /^(Play|Pause)/ }).first()).toBeVisible();
    await first.evaluate(async () => {
      const audio = document.querySelector("audio");
      if (!audio) throw new Error("no audio element");
      audio.muted = true;
      await audio.play();
    });
    const second = await home.tab("notes");
    await switchTo(second, home.bogdan);
    await first.waitForTimeout(12_000);
    expect(await first.evaluate(() => document.querySelector("audio")?.paused), "it still plays").toBe(false);

    expect(Number((await home.placeOf(home.ana, song.id)).locator)).toBeGreaterThan(5);
    expect(await home.placeOf(home.bogdan, song.id)).toEqual({ progress: 0, locator: null });
  });

  for (const withBanner of [false, true]) {
    const banners = withBanner ? ", with a recovered copy on offer" : "";

    it(`closes an open note and keeps what wasn't saved${banners}`, async ({ home }) => {
      const id = await home.make("/notes", "Ana's note");
      if (withBanner) {
        const earlier = await home.tab(`notes?note=${id}`);
        await expect(noteTitle(earlier)).toHaveValue("Ana's note");
        await watch(earlier, id, home.ana);
        await noteTitle(earlier).fill("Typed the first time");
        await expect(earlier.getByText("Not saved, retrying")).toBeVisible();
        await earlier.close();
      }
      const first = await home.tab(`notes?note=${id}`);
      await expect(noteTitle(first)).toHaveValue("Ana's note");
      if (withBanner) await expect(banner(first)).toBeVisible();
      await watch(first, id, home.ana);
      await noteTitle(first).fill("Typed before the switch");
      await expect(first.getByText("Not saved, retrying")).toBeVisible();

      const second = await home.tab("notes");
      await switchTo(second, home.bogdan);
      await expect(first).toHaveURL(/\/notes$/);
      await expect(rail(first)).toHaveText("Bogdan");
      await expect(first.getByRole("button", { name: "Open Ana's note" })).toHaveCount(0);
      await writesWork(first);
      await first.waitForTimeout(11_000);
      expect(await first.evaluate(() => window.sentForAnother), "nothing of the note is asked for or sent").toEqual([]);

      await switchTo(second, home.ana);
      await first.getByRole("button", { name: "Open Ana's note" }).click();
      await banner(first).getByRole("button", { name: "Restore them" }).click();
      await expect(noteTitle(first)).toHaveValue("Typed before the switch");
      await expect(first.getByRole("button", { name: /^Saved/ })).toBeVisible();
      if (withBanner) await expect(banner(first), "the older copy is on offer next").toBeVisible();
      else await expect(banner(first)).toHaveCount(0);
    });

    it(`closes an open LaTeX project and keeps what wasn't saved${banners}`, async ({ home }) => {
      const id = await home.make("/latex", "Ana's paper");
      await home.writeMain(id);
      if (withBanner) {
        const earlier = await home.tab(`latex?project=${id}`);
        await watch(earlier, id, home.ana);
        await source(earlier).getByText("The paragraph.").click();
        await earlier.keyboard.press("End");
        await earlier.keyboard.type(" First time.");
        await earlier.waitForTimeout(1500);
        await earlier.close();
      }
      const first = await home.tab(`latex?project=${id}`);
      await expect(source(first)).toContainText("The paragraph.");
      if (withBanner) await expect(banner(first)).toBeVisible();
      await watch(first, id, home.ana);
      await source(first).getByText("The paragraph.").click();
      await first.keyboard.press("End");
      await first.keyboard.type(" Before the switch.");

      const second = await home.tab("notes");
      await switchTo(second, home.bogdan);
      await expect(first).toHaveURL(/\/latex$/);
      await expect(rail(first)).toHaveText("Bogdan");
      await writesWork(first);
      await first.waitForTimeout(3000);
      expect(await first.evaluate(() => window.sentForAnother), "nothing of the project is asked for or sent").toEqual(
        [],
      );

      await switchTo(second, home.ana);
      await first
        .getByRole("button", { name: /Ana's paper/ })
        .first()
        .click();
      await banner(first).getByRole("button", { name: "Restore them" }).click();
      await expect(source(first)).toContainText("The paragraph. Before the switch.");
      if (withBanner) {
        await first.waitForTimeout(600);
        await banner(first).getByRole("button", { name: "Restore them" }).click();
        await expect(source(first)).toContainText("The paragraph. First time.");
      }
      await expect(banner(first)).toHaveCount(0);
    });
  }

  it("keeps a LaTeX save that was refused before it from the new person", async ({ home }) => {
    const id = await home.make("/latex", "Ana's paper");
    await home.writeMain(id);
    const first = await home.tab(`latex?project=${id}`);
    const second = await home.tab("notes");
    await expect(source(first)).toContainText("The paragraph.");
    await home.writeMain(id, MAIN.replace("The paragraph.", "The paragraph, from the phone."));
    let answer: (() => Promise<void>) | undefined;
    await first.route(/\/files\/main\.tex$/, async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      const response = await route.fetch();
      answer = () => route.fulfill({ response }).catch(() => undefined);
    });
    await source(first).getByText("The paragraph.").click();
    await first.keyboard.press("End");
    await first.keyboard.type(" Before the switch.");
    await expect.poll(() => answer !== undefined).toBe(true);

    await switchTo(second, home.bogdan);
    await expect(rail(first)).toHaveText("Bogdan");
    await answer?.();
    await first.waitForTimeout(1500);
    await expect(first).toHaveURL(/\/latex$/);
    await expect(first.getByText(/changed somewhere else/)).toHaveCount(0);
    await expect(first.getByText(/main\.tex|Ana's paper/)).toHaveCount(0);

    await switchTo(second, home.ana);
    await first
      .getByRole("button", { name: /Ana's paper/ })
      .first()
      .click();
    await expect(source(first)).toContainText("The paragraph, from the phone.");
    await banner(first).getByRole("button", { name: "Restore them" }).click();
    await expect(source(first)).toContainText("The paragraph. Before the switch.");
  });

  it("drops an answer that was asked for before it", async ({ home }) => {
    await home.make("/notes", "Ana's note");
    await home.serverAnswersFor(home.bogdan);
    await home.make("/notes", "Bogdan's note");
    await home.serverAnswersFor(home.ana);

    const first = await home.tab("notes");
    const second = await home.tab("notes");
    for (const tab of [first, second]) {
      await expect(tab.getByRole("button", { name: "Open Ana's note" })).toBeVisible();
    }
    const held: { answer: () => Promise<void> }[] = [];
    for (const tab of [first, second]) {
      const answer = await tab.context().request.get(api(tab.url().replace(/notes$/, ""), "/notes"));
      const anas: unknown = await answer.json();
      await tab.route(
        /\/atrium-api\/notes$/,
        (route) => {
          held.push({ answer: () => route.fulfill({ json: anas }).catch(() => undefined) });
        },
        { times: 1 },
      );
      // A list that is still loading isn't asked for again.
      const count = held.length + 1;
      await expect(async () => {
        await tab.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
        expect(held).toHaveLength(count);
      }).toPass();
    }
    await switchTo(second, home.bogdan);
    for (const tab of [first, second]) {
      await expect(tab.getByRole("button", { name: "Open Bogdan's note" })).toBeVisible();
    }
    for (const { answer } of held) await answer();
    for (const tab of [first, second]) {
      await tab.waitForTimeout(500);
      await expect(tab.getByRole("button", { name: "Open Ana's note" })).toHaveCount(0);
    }
  });
});
