import { writeFileSync } from "node:fs";

import type { Locator, Page, Route } from "@playwright/test";

import { expect as expectSoon, test as base } from "./fixtures";

const expect = expectSoon.configure({ timeout: 20_000 });

const COULD_NOT_SAVE = "Couldn't save. Try again.";
const NO_ANSWER = "The server didn't answer. Try again.";
const MINIMAL_PDF =
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";

class Server {
  private readonly page: Page;
  private readonly api: string;
  private readonly headers: Record<string, string>;
  private readonly made: string[] = [];
  private answer: ((route: Route) => Promise<void>) | null = null;

  constructor(page: Page, baseURL: string) {
    this.page = page;
    this.api = process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString();
    this.headers = { Origin: new URL(baseURL).origin };
  }

  async watch(): Promise<void> {
    await this.page.route(/\/atrium-api\/(notes|note-folders|latex|library)\b/, (route) =>
      this.answer && route.request().method() !== "GET" ? this.answer(route) : route.fallback(),
    );
  }

  goesAway(): void {
    this.answer = (route) => route.abort();
  }

  refuses(status: number, json: unknown): void {
    this.answer = (route) => route.fulfill({ status, json });
  }

  comesBack(): void {
    this.answer = null;
  }

  async make(path: string, data: unknown): Promise<string> {
    const made = await this.page.context().request.post(this.api + path, { headers: this.headers, data });
    expect(made.ok(), `POST ${path}`).toBe(true);
    const { id } = (await made.json()) as { id: string };
    this.made.unshift(`${path}/${id}`);
    return id;
  }

  async upload(name: string): Promise<void> {
    const made = await this.page.context().request.post(`${this.api}/library`, {
      headers: this.headers,
      multipart: { file: { name, mimeType: "application/pdf", buffer: Buffer.from(MINIMAL_PDF) } },
    });
    expect(made.ok(), "the book uploads").toBe(true);
    this.made.unshift(`/library/${((await made.json()) as { id: string }).id}`);
  }

  async clear(): Promise<void> {
    for (const path of this.made) await this.page.context().request.delete(this.api + path, { headers: this.headers });
  }
}

const test = base.extend<{ server: Server }>({
  server: async ({ page, baseURL }, use) => {
    const server = new Server(page, baseURL ?? "");
    await server.watch();
    await use(server);
    await server.clear();
  },
});

function messages(page: Page): Locator {
  return page.locator("[data-type=error]:has([data-type=error])");
}

async function saysOnce(page: Page, text = COULD_NOT_SAVE): Promise<void> {
  await expect(messages(page)).toHaveCount(1);
  await expect(messages(page)).toContainText(text);
}

async function fromMenu(page: Page, name: string, item: string): Promise<void> {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

test.describe("a change that can't be saved", () => {
  test("in the list of notes says so once, whichever it is", async ({ page, server }) => {
    await server.make("/note-folders", { name: "Failing folder", parentId: null });
    await server.make("/note-folders", { name: "Failing other", parentId: null });
    await server.make("/notes", { title: "Failing note" });
    await page.goto("notes");
    await expect(page.getByRole("button", { name: "Open Failing note" })).toBeVisible();
    server.goesAway();

    const moveTo = async (name: string) => {
      await fromMenu(page, name, "Move to…");
      await page.getByRole("radio", { name: "Failing other" }).click();
      await page.getByRole("button", { name: "Move", exact: true }).click();
    };
    const changes: (() => Promise<void>)[] = [
      () => page.getByRole("button", { name: "New note" }).click(),
      async () => {
        await fromMenu(page, "Failing note", "Delete");
        await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      },
      () => moveTo("Failing note"),
      () => moveTo("Failing folder"),
      () => fromMenu(page, "Failing folder", "Delete"),
    ];
    for (const change of changes) {
      await change();
      await saysOnce(page);
      await messages(page).getByText("Dismiss").click();
      await expect(messages(page)).toHaveCount(0);
    }

    server.comesBack();
    await moveTo("Failing note");
    await expect(page.getByRole("button", { name: /Failing other.*1 note/ })).toBeVisible();
    server.goesAway();
    await fromMenu(page, "Failing other", "Delete");
    const question = page.getByRole("dialog", { name: "Delete “Failing other”?" });
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(question).toContainText("Couldn’t delete the folder. Try again.");
    await expect(messages(page)).toHaveCount(0);
  });

  test("keeps a folder's name in its field until it is saved", async ({ page, server }) => {
    await server.make("/note-folders", { name: "Failing folder", parentId: null });
    await page.goto("notes");
    await expect(page.getByRole("button", { name: "More actions for Failing folder" })).toBeVisible();
    server.refuses(500, { error: "INTERNAL" });

    await fromMenu(page, "Failing folder", "Rename");
    const field = page.getByRole("textbox", { name: "Rename Failing folder" });
    await field.fill("Failing folder, renamed");
    await page.keyboard.press("Enter");
    await saysOnce(page);
    await expect(field).toHaveValue("Failing folder, renamed");
    server.comesBack();
    await field.press("Enter");
    await expect(field).toHaveCount(0);
    await expect(page.getByRole("button", { name: "More actions for Failing folder, renamed" })).toBeVisible();
    await expect(messages(page), "the message goes once the change is saved").toHaveCount(0);

    server.goesAway();
    await fromMenu(page, "Failing folder, renamed", "New folder inside");
    const inside = page.getByRole("textbox", { name: "New folder inside Failing folder, renamed" });
    await inside.fill("Failing inside");
    await page.keyboard.press("Enter");
    await saysOnce(page);
    await expect(inside).toHaveValue("Failing inside");
    server.comesBack();
    await inside.press("Enter");
    await expect(page.getByRole("button", { name: "More actions for Failing inside" })).toBeVisible();
  });

  test("in LaTeX says so once", async ({ page, server }) => {
    const id = await server.make("/latex", { title: "Failing paper" });
    await page.goto("latex");
    await expect(page.getByRole("button", { name: "Open Failing paper" })).toBeVisible();
    server.refuses(400, { error: "SOME_CODE", message: "The server said why." });
    await page.getByRole("button", { name: "New project" }).first().click();
    await saysOnce(page, "The server said why.");
    await messages(page).getByText("Dismiss").click();

    await fromMenu(page, "Failing paper", "Delete");
    const question = page.getByRole("dialog", { name: "Delete “Failing paper”?" });
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(question).toContainText("Couldn't delete the project. Try again.");
    await expect(messages(page)).toHaveCount(0);

    await page.goto(`latex?project=${id}`);
    const source = page.getByRole("textbox", { name: "main.tex source" });
    await source.click();
    await page.keyboard.type("% typed");
    await expect(page.getByText("Not saved")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(1);
    await page.waitForTimeout(500);
    await expect(messages(page)).toHaveCount(0);
  });

  test("in the library says so once", async ({ page, server }) => {
    await server.upload("failing-book.pdf");
    await page.goto("");
    await expect(page.getByRole("button", { name: /^Open failing.book/i }).first()).toBeVisible();
    server.goesAway();
    await page
      .getByRole("button", { name: /^More actions for failing.book/i })
      .first()
      .click();
    await page
      .getByRole("menuitem", { name: /remove|delete/i })
      .last()
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await saysOnce(page);
  });

  test("without a network fails at once, says so once when tried twice, and isn't made later", async ({ page }) => {
    await page.goto("notes");
    const newNote = page.getByRole("button", { name: "New note" }).first();
    await expect(newNote).toBeVisible();
    await page.context().setOffline(true);
    await newNote.click();
    await saysOnce(page);
    await newNote.click();
    await page.waitForTimeout(500);
    await saysOnce(page);
    let sent = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/notes")) sent += 1;
    });
    await page.context().setOffline(false);
    await page.waitForTimeout(2000);
    expect(sent, "nothing is made once the network is back").toBe(0);
  });

  test("because the session is over shows the sign-in only", async ({ page, server }) => {
    await page.goto("notes");
    await expect(page.getByRole("button", { name: "New note" }).first()).toBeVisible();
    await page.route(/\/atrium-api\/auth\//, (route) =>
      route.fulfill({ status: 401, json: { error: "UNAUTHORIZED" } }),
    );
    server.refuses(401, { error: "UNAUTHORIZED" });
    await page.getByRole("button", { name: "New note" }).first().click();
    await expect(page.getByRole("button", { name: /sign in/i }).first()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(messages(page)).toHaveCount(0);
  });
});

test.describe("a file that can't be added", () => {
  test("shows the server's reason beside its name", async ({ page, server }, info) => {
    const big = info.outputPath("too big.pdf");
    writeFileSync(big, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(51 * 1024 * 1024)]));
    const small = info.outputPath("no answer.pdf");
    writeFileSync(small, MINIMAL_PDF);
    await page.goto("");
    const picker = page.locator("input[type=file]").first();
    await expect(picker).toBeAttached();

    await picker.setInputFiles(big);
    const alert = page.getByRole("alert").filter({ hasText: ".pdf" });
    await expect(alert).toHaveText("too big.pdf: File exceeds the upload size limit.");
    server.goesAway();
    await picker.setInputFiles(small);
    await expect(alert).toHaveText(`no answer.pdf: ${NO_ANSWER}`);
    await expect(messages(page)).toHaveCount(0);
  });
});

for (const [path, list] of [
  ["", /\/library\?/],
  ["notes", /\/notes$/],
  ["latex", /\/latex$/],
] as const) {
  test(`a list that can't be loaded names no command: /${path}`, async ({ page }) => {
    await page.route(list, (route) =>
      route.request().resourceType() === "document" ? route.fallback() : route.abort(),
    );
    await page.goto(path);
    await expect(page.getByText("The server didn't answer. Try again in a moment.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByText(/npm|API/)).toHaveCount(0);
  });
}
