import { readFileSync } from "node:fs";

import type { Locator, Page } from "@playwright/test";

import { apiJson, expect, test } from "./fixtures";

interface Book {
  id: string;
  title: string;
  format: string;
}

const PDF = { file: "progress-walk.pdf", title: "progress-walk", mimeType: "application/pdf" };
const EPUB = { file: "progress-walk.epub", title: "Progress Walk Tale", mimeType: "application/epub+zip" };
const VERSIONED = "Reader state versions";

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function origin(baseURL: string): Record<string, string> {
  return { Origin: new URL(baseURL).origin };
}

async function removeBooks(page: Page, baseURL: string, title: string): Promise<void> {
  const books = await apiJson<Book[]>(page, baseURL, "/library");
  for (const book of books.filter((b) => b.title === title)) {
    await page.context().request.delete(api(baseURL, `/library/${book.id}`), { headers: origin(baseURL) });
  }
}

async function upload(page: Page, baseURL: string, fixture: typeof PDF): Promise<Book> {
  await removeBooks(page, baseURL, fixture.title);
  const response = await page.context().request.post(api(baseURL, "/library"), {
    headers: origin(baseURL),
    multipart: {
      file: {
        name: fixture.file,
        mimeType: fixture.mimeType,
        buffer: readFileSync(new URL(fixture.file, import.meta.url)),
      },
    },
  });
  expect(response.ok(), `${fixture.file} uploads`).toBe(true);
  return (await response.json()) as Book;
}

async function openFromLibrary(page: Page, title: string): Promise<Locator> {
  await page.goto("");
  await page
    .getByRole("button", { name: `Open ${title}` })
    .first()
    .click();
  return page.getByRole("textbox", { name: /Go to page \(1 to \d+\)/ });
}

async function search(page: Page, query: string): Promise<Locator> {
  const panel = page.getByRole("dialog", { name: "Search" });
  if (!(await panel.isVisible())) await page.getByRole("button", { name: "Search in book" }).click();
  await expect(panel).toBeVisible();
  const field = panel.getByPlaceholder("Search in book…");
  await field.fill(query);
  await field.press("Enter");
  return panel;
}

function toolbar(page: Page): Locator {
  return page.locator("div.z-chrome", { has: page.getByRole("button", { name: "Back to library" }) });
}

test.describe.configure({ timeout: 90_000 });

test.describe("the reader's state", () => {
  test.afterEach(async ({ page, baseURL }) => {
    for (const title of [PDF.title, EPUB.title, VERSIONED]) await removeBooks(page, baseURL ?? "", title);
  });

  test("a PDF opens at its saved page, and pages turn both ways", async ({ page, baseURL }) => {
    const book = await upload(page, baseURL ?? "", PDF);
    const saved = await page.context().request.patch(api(baseURL ?? "", `/library/${book.id}/progress`), {
      headers: origin(baseURL ?? ""),
      data: { progress: 5 / 8, locator: "5" },
    });
    expect(saved.ok(), "the saved place is stored").toBe(true);

    const pageField = await openFromLibrary(page, PDF.title);
    await expect(pageField).toHaveValue("5", { timeout: 20_000 });

    await page.keyboard.press("ArrowRight");
    await expect(pageField).toHaveValue("6");
    await page.keyboard.press("ArrowRight");
    await expect(pageField).toHaveValue("7");
    await page.keyboard.press("ArrowLeft");
    await expect(pageField).toHaveValue("6");
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(pageField).toHaveValue("5");
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(pageField).toHaveValue("6");
  });

  test("PDF search jumps to each hit, answers the last question, and starts empty when reopened", async ({
    page,
    baseURL,
  }) => {
    await upload(page, baseURL ?? "", PDF);
    const pageField = await openFromLibrary(page, PDF.title);
    await expect(pageField).toHaveValue("1", { timeout: 20_000 });

    let panel = await search(page, "progress walk");
    await expect(panel.getByText("8 results")).toBeVisible();
    await panel.getByRole("button").filter({ hasText: "progress walk" }).nth(2).click();
    await expect(panel).toBeHidden();
    await expect(pageField).toHaveValue("3");

    await page.getByRole("button", { name: "Search in book" }).click();
    panel = page.getByRole("dialog", { name: "Search" });
    await expect(panel.getByPlaceholder("Search in book…")).toHaveValue("");
    await expect(panel.getByText("Search the whole book. Results are grouped by chapter.")).toBeVisible();

    await search(page, "Page 4");
    await expect(panel.getByText("1 result", { exact: true })).toBeVisible();
    await panel.getByRole("button", { name: "Close search" }).click();
    await expect(panel).toBeHidden();
    await page.getByRole("button", { name: "Search in book" }).click();
    await expect(panel.getByPlaceholder("Search in book…")).toHaveValue("");
    await expect(panel.getByText("Search the whole book. Results are grouped by chapter.")).toBeVisible();

    await search(page, "nothing like this");
    await expect(panel.getByText("No matches for “nothing like this”.")).toBeVisible();
    await search(page, "Page 6");
    await expect(panel.getByText("1 result", { exact: true })).toBeVisible();
    await panel.getByRole("button").filter({ hasText: "Page 6" }).first().click();
    await expect(pageField).toHaveValue("6");
  });

  test("EPUB search jumps into a later chapter", async ({ page, baseURL }) => {
    await upload(page, baseURL ?? "", EPUB);
    const pageField = await openFromLibrary(page, EPUB.title);
    await expect(pageField).toHaveValue("1", { timeout: 20_000 });

    const panel = await search(page, "Chapter 4");
    const hits = panel.getByRole("button").filter({ hasText: "Chapter 4" });
    await expect(hits.first()).toBeVisible({ timeout: 20_000 });
    await hits.first().click();
    await expect(panel).toBeHidden();
    await expect.poll(async () => Number(await pageField.inputValue()), { timeout: 20_000 }).toBeGreaterThan(1);

    await page.getByRole("button", { name: "Search in book" }).click();
    await expect(page.getByRole("dialog", { name: "Search" }).getByPlaceholder("Search in book…")).toHaveValue("");
  });

  test("the version picker opens the other version", async ({ page, baseURL }) => {
    const base = baseURL ?? "";
    const request = page.context().request;
    const created = await request.post(api(base, "/latex"), { headers: origin(base), data: { title: VERSIONED } });
    const project = (await created.json()) as { id: string };
    for (const words of ["First edition words.", "Second edition words."]) {
      const written = await request.put(api(base, `/latex/${project.id}/files/main.tex`), {
        headers: { ...origin(base), "Content-Type": "text/plain; charset=utf-8" },
        data: `\\documentclass{article}\n\\begin{document}\n${words}\n\\end{document}\n`,
      });
      expect(written.ok()).toBe(true);
      const published = await request.post(api(base, `/latex/${project.id}/publish`), { headers: origin(base) });
      expect(published.ok(), "the project publishes").toBe(true);
    }

    try {
      const pageField = await openFromLibrary(page, VERSIONED);
      await expect(pageField).toHaveValue("1", { timeout: 20_000 });
      await expect(page.getByText("Second edition words.")).toBeVisible({ timeout: 20_000 });

      await page.mouse.move(640, 300);
      await page.getByRole("button", { name: "Choose a version" }).click();
      await page.getByRole("button", { name: /^Version 1/ }).click();
      await expect(page.getByText("First edition words.")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole("button", { name: "Choose a version" })).toContainText("Version 1");

      await page.keyboard.press("Shift");
      await page.getByRole("button", { name: "Back to library" }).click();
      const [book] = (await apiJson<Book[]>(page, base, "/library")).filter((b) => b.title === VERSIONED);
      const listed = await apiJson<{ versions: { id: string; versionNo: number }[] }>(
        page,
        base,
        `/library/${book?.id ?? ""}/versions`,
      );
      const first = listed.versions.find((v) => v.versionNo === 1);
      const saved = await request.patch(api(base, `/library/${book?.id ?? ""}/progress`), {
        headers: origin(base),
        data: { progress: 1, locator: "1", versionId: first?.id },
      });
      expect(saved.ok(), "version 1 is the one last read").toBe(true);
      await openFromLibrary(page, VERSIONED);
      await expect(page.getByText("First edition words.")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole("button", { name: "Choose a version" })).toContainText("Version 1");
    } finally {
      await request.delete(api(base, `/latex/${project.id}`), { headers: origin(base) });
    }
  });

  test("the bars hide when the reader is idle and come back on a move", async ({ page, baseURL }) => {
    await upload(page, baseURL ?? "", PDF);
    const pageField = await openFromLibrary(page, PDF.title);
    await expect(pageField).toHaveValue("1", { timeout: 20_000 });

    await page.mouse.move(640, 300);
    await expect(toolbar(page)).toHaveClass(/opacity-100/);
    await expect(toolbar(page)).toHaveClass(/opacity-0/, { timeout: 8_000 });
    await page.mouse.move(600, 320);
    await expect(toolbar(page)).toHaveClass(/opacity-100/);
    await expect(toolbar(page)).toHaveClass(/opacity-0/, { timeout: 8_000 });
  });
});
