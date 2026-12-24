import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import { apiJson, expect, test } from "./fixtures";

const BOOKS = {
  pdf: { file: "progress-walk.pdf", title: "progress-walk", mimeType: "application/pdf" },
  epub: { file: "progress-walk.epub", title: "Progress Walk Tale", mimeType: "application/epub+zip" },
};
// Long enough for a page that was going to turn to have turned.
const SETTLED_MS = 800;

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

async function removeBooks(page: Page, baseURL: string): Promise<void> {
  const titles = Object.values(BOOKS).map((book) => book.title);
  for (const book of await apiJson<{ id: string; title: string }[]>(page, baseURL, "/library")) {
    if (!titles.includes(book.title)) continue;
    await page.context().request.delete(api(baseURL, `/library/${book.id}`), {
      headers: { Origin: new URL(baseURL).origin },
    });
  }
}

async function open(page: Page, baseURL: string, format: keyof typeof BOOKS) {
  const { file, title, mimeType } = BOOKS[format];
  await removeBooks(page, baseURL);
  const uploaded = await page.context().request.post(api(baseURL, "/library"), {
    headers: { Origin: new URL(baseURL).origin },
    multipart: { file: { name: file, mimeType, buffer: readFileSync(new URL(file, import.meta.url)) } },
  });
  expect(uploaded.ok(), "the book uploads").toBe(true);
  await page.goto("");
  await page
    .getByRole("button", { name: `Open ${title}` })
    .first()
    .click();
  const field = page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
  await expect(field).toHaveValue("1", { timeout: 20_000 });
  return field;
}

async function stays(page: Page, field: ReturnType<Page["getByRole"]>, at: string): Promise<void> {
  await page.waitForTimeout(SETTLED_MS);
  await expect(field).toHaveValue(at);
}

test.describe.configure({ timeout: 60_000 });
test.afterEach(async ({ page, baseURL }) => removeBooks(page, baseURL ?? ""));

test("keys on the page turn it, unless Alt or Ctrl is held", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "pdf");
  await page.keyboard.press("Space");
  await expect(field).toHaveValue("2");
  await page.keyboard.press("ArrowRight");
  await expect(field).toHaveValue("3");
  await page.keyboard.press("ArrowLeft");
  await expect(field).toHaveValue("2");
  await page.keyboard.press("Control+ArrowRight");
  await page.keyboard.press("Alt+ArrowRight");
  await page.keyboard.press("Meta+ArrowRight");
  await stays(page, field, "2");
});

test("Space on a button presses it once, and the arrows there still turn", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "pdf");
  await page.getByRole("button", { name: "Next page" }).focus();
  await page.keyboard.press("Space");
  await expect(field).toHaveValue("2");
  await stays(page, field, "2");
  await page.keyboard.press("ArrowRight");
  await expect(field).toHaveValue("3");
  await page.getByRole("button", { name: "Previous page" }).focus();
  await page.keyboard.press("Space");
  await expect(field).toHaveValue("2");
  await stays(page, field, "2");
});

test("the progress slider keeps its arrows", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "pdf");
  await page.getByRole("slider", { name: "Reading progress" }).focus();
  await page.keyboard.press("PageDown");
  await stays(page, field, "1");
});

test("Escape closes the page field without a jump, and Enter jumps", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "pdf");
  await field.focus();
  await field.fill("40");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await expect(field).not.toBeFocused();
  await stays(page, field, "1");
  await field.focus();
  await field.fill("6");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("6");
});

test("keys in an EPUB's text follow the same rules", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "epub");
  const text = page.frameLocator("iframe").first().locator("body");
  const press = (key: string) => text.press(key);
  await press("Control+ArrowRight");
  await press("Alt+ArrowRight");
  await stays(page, field, "1");
  await press("ArrowRight");
  await expect(field).not.toHaveValue("1");
});

async function setPageMode(page: Page, baseURL: string, pageMode: "paged" | "scroll"): Promise<void> {
  const profiles = await apiJson<{ id: string; name: string }[]>(page, baseURL, "/profiles");
  const profile = profiles.find((p) => p.name === "Default") ?? profiles[0];
  const saved = await page.context().request.patch(api(baseURL, `/profiles/${profile?.id}/preferences`), {
    headers: { Origin: new URL(baseURL).origin },
    data: { pageMode },
  });
  expect(saved.ok(), "the view is saved to the profile").toBe(true);
}

test("Go jumps on a click that no mouse press came before", async ({ page, baseURL }) => {
  const field = await open(page, baseURL ?? "", "pdf");
  await field.focus();
  await field.fill("6");
  await page.getByRole("button", { name: "Go to page", exact: true }).dispatchEvent("click");
  await expect(field).not.toBeFocused();
  await expect(field).toHaveValue("6");
  await page.keyboard.press("ArrowRight");
  await expect(field).toHaveValue("7");
});

test.describe("in scroll view", () => {
  test.beforeEach(async ({ page, baseURL }) => setPageMode(page, baseURL ?? "", "scroll"));
  test.afterEach(async ({ page, baseURL }) => setPageMode(page, baseURL ?? "", "paged"));

  test("Page Down, Space and Page Up in an EPUB's text each move it one view height", async ({ page, baseURL }) => {
    const { file, title, mimeType } = BOOKS.epub;
    await removeBooks(page, baseURL ?? "");
    const uploaded = await page.context().request.post(api(baseURL ?? "", "/library"), {
      headers: { Origin: new URL(baseURL ?? "").origin },
      multipart: { file: { name: file, mimeType, buffer: readFileSync(new URL(file, import.meta.url)) } },
    });
    expect(uploaded.ok(), "the book uploads").toBe(true);
    await page.goto("");
    await page
      .getByRole("button", { name: `Open ${title}` })
      .first()
      .click();
    const view = page.locator('[data-reader-flow="scroll"] .epub-container');
    const text = page.frameLocator('[data-reader-flow="scroll"] iframe').first().locator("body");
    await expect(text).toContainText("Chapter 1", { timeout: 20_000 });

    await view
      .locator("iframe")
      .first()
      .evaluate((frame) => (frame as HTMLIFrameElement).contentWindow?.focus());
    expect(await page.evaluate(() => document.activeElement?.tagName), "the focus is in the text").toBe("IFRAME");
    const height = await view.evaluate((el) => el.clientHeight);
    const top = () => view.evaluate((el) => el.scrollTop);
    const start = await top();
    const moves: [key: string, to: number][] = [
      ["PageDown", start + height],
      ["Space", start + 2 * height],
      ["PageUp", start + height],
    ];
    for (const [key, to] of moves) {
      await page.keyboard.press(key);
      await expect.poll(top, `${key} moves the text`).toBe(to);
      await page.waitForTimeout(SETTLED_MS);
      expect(await top(), `${key} moves the text one view height and no further`).toBe(to);
    }
  });

  test("a mouse press on Go asks for the page once", async ({ page, baseURL }) => {
    const field = await open(page, baseURL ?? "", "pdf");
    // In scroll view a jump scrolls its page into view, and that call can be counted from outside.
    await page.evaluate(() => {
      const seen = window as unknown as { scrolledIntoView: number };
      seen.scrolledIntoView = 0;
      const scrollIntoView = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...args: Parameters<typeof scrollIntoView>) {
        seen.scrolledIntoView += 1;
        scrollIntoView.apply(this, args);
      };
    });
    await field.focus();
    await field.fill("6");
    await page.getByRole("button", { name: "Go to page", exact: true }).click();
    await expect(field).toHaveValue("6");
    await expect(field).not.toBeFocused();
    await page.waitForTimeout(SETTLED_MS);
    const asked = await page.evaluate(() => (window as unknown as { scrolledIntoView: number }).scrolledIntoView);
    expect(asked, "the page was asked for once").toBe(1);
  });
});
