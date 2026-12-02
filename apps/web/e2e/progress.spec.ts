import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import { apiJson, expect, test } from "./fixtures";

interface Book {
  id: string;
  title: string;
  progress: number;
  locator: string | null;
}

type Format = "pdf" | "epub";
type Leave = "Back to library" | "the browser's back";

const FIXTURES: Record<Format, { file: string; title: string; mimeType: string }> = {
  pdf: { file: "progress-walk.pdf", title: "progress-walk", mimeType: "application/pdf" },
  epub: { file: "progress-walk.epub", title: "Progress Walk Tale", mimeType: "application/epub+zip" },
};

const PAGES_READ = 4;
const PAST_THE_DEBOUNCE_MS = 2500;

function apiUrl(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

async function removeBooks(page: Page, baseURL: string, title: string): Promise<void> {
  const books = await apiJson<Book[]>(page, baseURL, "/library");
  for (const book of books.filter((b) => b.title === title)) {
    await page.context().request.delete(apiUrl(baseURL, `/library/${book.id}`), {
      headers: { Origin: new URL(baseURL).origin },
    });
  }
}

async function uploadFixture(page: Page, baseURL: string, format: Format): Promise<Book> {
  const { file, title, mimeType } = FIXTURES[format];
  await removeBooks(page, baseURL, title);
  const response = await page.context().request.post(apiUrl(baseURL, "/library"), {
    headers: { Origin: new URL(baseURL).origin },
    multipart: { file: { name: file, mimeType, buffer: readFileSync(new URL(file, import.meta.url)) } },
  });
  expect(response.ok(), `the ${format} fixture uploads`).toBe(true);
  return (await response.json()) as Book;
}

async function stored(page: Page, baseURL: string, id: string): Promise<Pick<Book, "progress" | "locator">> {
  const { progress, locator } = await apiJson<Book>(page, baseURL, `/library/${id}`);
  return { progress, locator };
}

async function readAndLeave(page: Page, baseURL: string, format: Format, leave: Leave): Promise<void> {
  const book = await uploadFixture(page, baseURL, format);
  await page.goto("");
  await page
    .getByRole("button", { name: `Open ${book.title}` })
    .first()
    .click();

  const pageField = page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
  await expect(pageField).toHaveValue("1", { timeout: 20_000 });
  for (let i = 0; i < PAGES_READ; i++) {
    const before = await pageField.inputValue();
    await page.keyboard.press("ArrowRight");
    await expect(pageField).not.toHaveValue(before);
  }
  const pageInView = await pageField.inputValue();

  await page.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  const whileReading = await stored(page, baseURL, book.id);
  expect(whileReading.locator, "the reader saved where it is").not.toBeNull();
  if (format === "pdf") expect(whileReading.locator).toBe(pageInView);

  if (leave === "Back to library") {
    await page.keyboard.press("Shift");
    await page.getByRole("button", { name: "Back to library" }).click();
  } else {
    await page.goBack();
  }
  const openAgain = page.getByRole("button", { name: `Open ${book.title}` }).first();
  await expect(openAgain).toBeVisible();
  await page.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  expect(await stored(page, baseURL, book.id), "leaving keeps the place").toEqual(whileReading);

  await openAgain.click();
  await expect(pageField).toHaveValue(pageInView, { timeout: 20_000 });
  await page.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  expect(await stored(page, baseURL, book.id), "reopening keeps the place").toEqual(whileReading);

  await page.reload();
  await expect(pageField).toHaveValue(pageInView, { timeout: 20_000 });
  await page.waitForTimeout(PAST_THE_DEBOUNCE_MS);
  expect(await stored(page, baseURL, book.id), "a fresh load keeps the place").toEqual(whileReading);
}

test.describe.configure({ timeout: 60_000 });

test.afterEach(async ({ page, baseURL }) => {
  for (const { title } of Object.values(FIXTURES)) await removeBooks(page, baseURL ?? "", title);
});

for (const format of ["pdf", "epub"] as const) {
  for (const leave of ["Back to library", "the browser's back"] as const) {
    test(`a ${format.toUpperCase()} left by ${leave} reopens at the page it was on`, async ({ page, baseURL }) => {
      await readAndLeave(page, baseURL ?? "", format, leave);
    });
  }
}
