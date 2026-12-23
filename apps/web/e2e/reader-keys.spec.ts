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
