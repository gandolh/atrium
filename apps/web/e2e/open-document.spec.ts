import type { Page, Route } from "@playwright/test";

import { it } from "./devices";
import { expect, test } from "./fixtures";

const TITLE = "Stays open";
const MAIN = "\\documentclass{article}\n\\begin{document}\nThe paragraph.\n\\end{document}\n";
// A failed load is asked for three times, a second and then two seconds apart.
const GIVEN_UP = { timeout: 15_000 };

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function origin(baseURL: string): Record<string, string> {
  return { Origin: new URL(baseURL).origin };
}

async function make(page: Page, baseURL: string, path: "/notes" | "/latex"): Promise<string> {
  const created = await page.context().request.post(api(baseURL, path), {
    headers: origin(baseURL),
    data: { title: TITLE },
  });
  expect(created.ok(), "the document is created").toBe(true);
  return ((await created.json()) as { id: string }).id;
}

async function answerGets(page: Page, pattern: RegExp, status: number): Promise<{ asked: number }> {
  const count = { asked: 0 };
  await page.route(pattern, (route: Route) => {
    if (route.request().method() !== "GET" || route.request().resourceType() === "document") return route.fallback();
    count.asked += 1;
    return route.fulfill({ status, json: { error: "FORCED" } });
  });
  return count;
}

// The app reads its open document again when the window comes back.
async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await getFocus(page);
}

// Another window was in front, and this one stayed in sight.
async function getFocus(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

test.describe("a note", () => {
  let id: string;
  const reads = () => new RegExp(`/atrium-api/notes/${id}$`);
  test.beforeEach(async ({ page, baseURL }) => {
    id = await make(page, baseURL ?? "", "/notes");
  });
  test.afterEach(async ({ page, baseURL }) => {
    await page.context().request.delete(api(baseURL ?? "", `/notes/${id}`), { headers: origin(baseURL ?? "") });
  });

  test("whose first load fails says so, and Try again opens it", async ({ page }) => {
    await answerGets(page, reads(), 500);
    await page.goto(`notes?note=${id}`);
    await expect(page.getByRole("heading", { name: "Couldn't open this note" })).toBeVisible(GIVEN_UP);
    await page.unroute(reads());
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(TITLE);
  });

  test("that is gone says that it couldn't be opened", async ({ page }) => {
    await answerGets(page, reads(), 404);
    await page.goto(`notes?note=${id}`);
    await expect(page.getByRole("heading", { name: "Couldn't open this note" })).toBeVisible(GIVEN_UP);
  });

  test("stays open, with its cursor, when a second load fails", async ({ page }) => {
    await page.goto(`notes?note=${id}`);
    const title = page.getByRole("textbox", { name: "Note title" });
    await expect(title).toHaveValue(TITLE);
    await title.focus();
    await title.evaluate((input: HTMLInputElement) => input.setSelectionRange(5, 5));
    const count = await answerGets(page, reads(), 500);
    await comeBack(page);
    await expect.poll(() => count.asked, GIVEN_UP).toBe(3);
    await page.waitForTimeout(500);
    await expect(title).toBeFocused();
    await page.keyboard.type("!");
    await expect(title).toHaveValue("Stays! open");
  });

  test("that is too large to save says so, not that it is trying again", async ({ page }) => {
    await page.goto(`notes?note=${id}`);
    const title = page.getByRole("textbox", { name: "Note title" });
    await expect(title).toHaveValue(TITLE);
    await page.route(reads(), (route) =>
      route.request().method() === "GET"
        ? route.fallback()
        : route.fulfill({ status: 413, json: { error: "NOTE_TOO_LARGE" } }),
    );
    await title.fill("Far too large");
    await expect(page.getByRole("status").filter({ hasText: "Not saved" })).toHaveText("Not saved, too large");
  });
});

test.describe("a LaTeX project", () => {
  let id: string;
  const everyRead = () => new RegExp(`/atrium-api/latex/${id}(/files(/[^?]*)?)?$`);
  const projectAndFiles = () => new RegExp(`/atrium-api/latex/${id}(/files)?$`);
  const listOfFiles = () => new RegExp(`/atrium-api/latex/${id}/files$`);
  const openFileRead = () => new RegExp(`/atrium-api/latex/${id}/files/main\\.tex$`);
  test.beforeEach(async ({ page, baseURL }) => {
    id = await make(page, baseURL ?? "", "/latex");
    const written = await page.context().request.put(api(baseURL ?? "", `/latex/${id}/files/main.tex`), {
      headers: { ...origin(baseURL ?? ""), "Content-Type": "text/plain; charset=utf-8" },
      data: MAIN,
    });
    expect(written.ok(), "main.tex is written").toBe(true);
  });
  test.afterEach(async ({ page, baseURL }) => {
    await page.context().request.delete(api(baseURL ?? "", `/latex/${id}`), { headers: origin(baseURL ?? "") });
  });

  test("whose first load fails says that the server didn't answer, and Try again opens it", async ({ page }) => {
    await answerGets(page, everyRead(), 500);
    await page.goto(`latex?project=${id}`);
    await expect(page.getByRole("heading", { name: "The server didn't answer" })).toBeVisible(GIVEN_UP);
    await expect(page.getByRole("heading", { name: "Project not found" })).toHaveCount(0);
    await page.unroute(everyRead());
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("textbox", { name: "Project title" })).toHaveValue(TITLE);
  });

  test("that is gone is not found", async ({ page }) => {
    await answerGets(page, everyRead(), 404);
    await page.goto(`latex?project=${id}`);
    await expect(page.getByRole("heading", { name: "Project not found" })).toBeVisible(GIVEN_UP);
  });

  test("stays open, with its text, files and cursor, when a second load fails", async ({ page }) => {
    await page.goto(`latex?project=${id}`);
    const source = page.getByRole("textbox", { name: "main.tex source" });
    await source.getByText("The paragraph.").click();
    await page.keyboard.press("End");
    const around = await answerGets(page, projectAndFiles(), 500);
    const openFile = await answerGets(page, openFileRead(), 500);
    await comeBack(page);
    // The project and its files, three times each. The open file has nothing unsaved, so it is read once more.
    await expect.poll(() => around.asked, GIVEN_UP).toBe(6);
    await page.waitForTimeout(500);
    expect(openFile.asked, "reads of the open file").toBe(1);
    await expect(source).toBeFocused();
    await page.keyboard.type(" More.");
    await expect(source).toContainText("The paragraph. More.");
    await expect(page.getByRole("complementary", { name: "Project files" })).toContainText("main.tex");
  });

  test("doesn't read its open file when the window gets the focus while that has unsaved text", async ({ page }) => {
    await page.goto(`latex?project=${id}`);
    const source = page.getByRole("textbox", { name: "main.tex source" });
    await source.getByText("The paragraph.").click();
    await page.keyboard.press("End");
    // Every save is refused, so the text stays unsaved however long this takes.
    await page.route(openFileRead(), (route) => route.fulfill({ status: 500, json: { error: "FORCED" } }));
    const list = await answerGets(page, listOfFiles(), 500);
    const openFile = await answerGets(page, openFileRead(), 500);
    await page.keyboard.type(" More.");
    await expect(source).toContainText("The paragraph. More.");
    await getFocus(page);
    await expect.poll(() => list.asked, GIVEN_UP).toBe(3);
    await page.waitForTimeout(500);
    expect(openFile.asked, "reads of the open file").toBe(0);
    await expect(source).toBeFocused();
    await expect(source).toContainText("The paragraph. More.");
  });
});

test.describe("a published document", () => {
  const FILE = /\/atrium-api\/library\/[^/]+\/file(\?.*)?$/;
  const NOT_ON_THE_SERVER = "Its file isn't on the server.";
  const NOT_FINISHED = "The download didn't finish. The connection may have dropped.";

  it("whose file is gone says so, has no delete, and opens once the file is back", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await phone.route(FILE, (route) => route.fulfill({ status: 404, json: { error: "Version file not found." } }));
    await phone.goto(`read?book=${book.id}`);
    await expect(phone.getByRole("heading", { name: `Couldn't open “${book.title}”` })).toBeVisible();
    await expect(phone.getByText(NOT_ON_THE_SERVER)).toBeVisible();
    await expect(phone.getByText(NOT_FINISHED)).toHaveCount(0);
    await expect(phone.getByRole("button", { name: /^Delete/ })).toHaveCount(0);

    await phone.unroute(FILE);
    await phone.getByRole("button", { name: "Try again" }).click();
    await expect(phone.getByText("First edition, sheet 1.").first()).toBeVisible({ timeout: 20_000 });
  });

  it("whose download drops says that it didn't finish", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await phone.route(FILE, (route) => route.abort());
    await phone.goto(`read?book=${book.id}`);
    await expect(phone.getByText(NOT_FINISHED)).toBeVisible();
    await expect(phone.getByText(NOT_ON_THE_SERVER)).toHaveCount(0);
  });
});
