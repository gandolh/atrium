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

interface Place {
  section: string;
  offset: number;
  words: string;
}

const FIRST_SIZE = { width: 1000, height: 700 };
const OTHER_SIZES = [
  { width: 900, height: 650 },
  { width: 560, height: 520 },
  { width: 420, height: 500 },
];

async function setPageMode(page: Page, baseURL: string, pageMode: "paged" | "scroll"): Promise<void> {
  const profiles = await apiJson<{ id: string; name: string }[]>(page, baseURL, "/profiles");
  const profile = profiles.find((p) => p.name === "Default") ?? profiles[0];
  const saved = await page.context().request.patch(api(baseURL, `/profiles/${profile?.id}/preferences`), {
    headers: origin(baseURL),
    data: { pageMode },
  });
  expect(saved.ok(), "the view is saved to the profile").toBe(true);
}

/** The first line the EPUB shows: its chapter, how many characters of the chapter come before it, and its words. */
async function topOfText(page: Page): Promise<Place | null> {
  return page.evaluate(() => {
    const view = document.querySelector("[data-reader-flow] .epub-container");
    if (!view) return null;
    const box = view.getBoundingClientRect();
    for (const frame of view.querySelectorAll("iframe")) {
      const doc = frame.contentDocument;
      if (!doc?.body) continue;
      const at = frame.getBoundingClientRect();
      const texts: Node[] = [];
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node);
      for (const node of texts) {
        if ((node.textContent ?? "").trim() === "") continue;
        const range = doc.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          const left = rect.left + at.left;
          const shown =
            left >= box.left - 1 &&
            left < box.right - 1 &&
            rect.bottom + at.top > box.top + 1 &&
            rect.top + at.top < box.bottom;
          if (!shown) continue;
          const caret = doc.caretRangeFromPoint(rect.left + 1, rect.top + rect.height / 2);
          const index = caret ? texts.indexOf(caret.startContainer) : -1;
          if (!caret || index === -1) continue;
          const before = texts.slice(0, index).reduce((sum, text) => sum + (text.textContent ?? "").length, 0);
          return {
            section: frame.closest(".epub-view")?.getAttribute("ref") ?? "",
            offset: before + caret.startOffset,
            words: (caret.startContainer.textContent ?? "").slice(caret.startOffset, caret.startOffset + 40),
          };
        }
      }
    }
    return null;
  });
}

/** Waits until the EPUB shows text and the same line has held the top for six looks in a row. */
async function settledTop(page: Page): Promise<Place> {
  let place: Place | null = null;
  let last = "";
  let held = 0;
  await expect
    .poll(
      async () => {
        place = await topOfText(page);
        const now = JSON.stringify(place);
        held = place !== null && now === last ? held + 1 : 0;
        last = now;
        return held;
      },
      { intervals: [100], timeout: 30_000, message: "the reader settles on a line" },
    )
    .toBeGreaterThanOrEqual(6);
  if (place === null) throw new Error("the reader shows no text");
  return place;
}

/** The reader comes to rest on that line. It is given time: it shows its place again a moment after the last change. */
async function restsOn(page: Page, line: Place, message: string): Promise<void> {
  await expect.poll(() => settledTop(page), { intervals: [100], timeout: 20_000, message }).toEqual(line);
}

async function openAtPageFive(page: Page, baseURL: string): Promise<Locator> {
  await page.setViewportSize(FIRST_SIZE);
  await upload(page, baseURL, EPUB);
  const pageField = await openFromLibrary(page, EPUB.title);
  await expect(pageField).toHaveValue("1", { timeout: 20_000 });
  for (const next of ["2", "3", "4", "5"]) {
    await page.keyboard.press("ArrowRight");
    await expect(pageField).toHaveValue(next);
  }
  return pageField;
}

/** Twice through the three other sizes and back, waiting for the reader at each. The first line holds. */
async function slowWalks(page: Page, first: Place): Promise<void> {
  for (const round of [1, 2]) {
    for (const size of [...OTHER_SIZES, FIRST_SIZE]) {
      await page.setViewportSize(size);
      await settledTop(page);
    }
    await restsOn(page, first, `the top line after round ${round}`);
  }
}

/** The four sizes with no wait between them, until one such walk fits in 100 ms. The first line holds after each. */
async function fastWalks(page: Page, first: Place): Promise<void> {
  await page.evaluate(() => {
    const seen: number[] = [];
    (window as unknown as { resizedAt: number[] }).resizedAt = seen;
    window.addEventListener("resize", () => seen.push(performance.now()));
  });
  let fastest = Infinity;
  for (let walk = 0; walk < 5 && fastest > 100; walk++) {
    await page.evaluate(() => {
      (window as unknown as { resizedAt: number[] }).resizedAt.length = 0;
    });
    for (const size of [...OTHER_SIZES, FIRST_SIZE]) await page.setViewportSize(size);
    await restsOn(page, first, "the top line after a fast walk");
    const seen = await page.evaluate(() => (window as unknown as { resizedAt: number[] }).resizedAt);
    expect(seen.length, "the window changed its size more than once").toBeGreaterThan(1);
    fastest = Math.min(fastest, (seen.at(-1) ?? 0) - (seen[0] ?? 0));
  }
  expect(fastest, "one walk had its four sizes within 100 ms").toBeLessThanOrEqual(100);
}

test.describe("an EPUB's place when the window changes its size", () => {
  test.describe.configure({ timeout: 180_000 });
  test.afterEach(async ({ page, baseURL }) => {
    await setPageMode(page, baseURL ?? "", "paged");
    await removeBooks(page, baseURL ?? "", EPUB.title);
  });

  test("in paged view, page 5 of a chapter is back after every walk through the sizes", async ({ page, baseURL }) => {
    const pageField = await openAtPageFive(page, baseURL ?? "");
    const first = await settledTop(page);
    expect(first.section, "page 5 is in the first chapter").toBe("0");

    await slowWalks(page, first);
    await expect(pageField).toHaveValue("5");
    await fastWalks(page, first);
    await expect(pageField).toHaveValue("5");
  });

  // Four views down is where page 5 of the chapter is. Two views down the top edge cuts a paragraph's last line, and
  // there epub.js names the paragraph's start as the place.
  for (const views of [2, 4]) {
    test(`in scroll view, the same line is at the top after every walk through the sizes, ${views} views down`, async ({
      page,
      baseURL,
    }) => {
      await setPageMode(page, baseURL ?? "", "scroll");
      await page.setViewportSize(FIRST_SIZE);
      await upload(page, baseURL ?? "", EPUB);
      await page.goto("");
      await page
        .getByRole("button", { name: `Open ${EPUB.title}` })
        .first()
        .click();
      const view = page.locator('[data-reader-flow="scroll"] .epub-container');
      await expect(view).toBeVisible({ timeout: 20_000 });
      await settledTop(page);
      const height = await view.evaluate((el) => el.clientHeight);
      for (let down = 1; down <= views; down++) {
        await page.keyboard.press("Space");
        await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(down * height);
      }
      const first = await settledTop(page);
      expect(first.section, "the place is in the first chapter").toBe("0");

      await slowWalks(page, first);
      await fastWalks(page, first);
    });
  }

  test("pages turned at a small size are where the way back starts", async ({ page, baseURL }) => {
    await openAtPageFive(page, baseURL ?? "");
    const five = await settledTop(page);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await topOfText(page))?.offset ?? 0).toBeGreaterThan(five.offset);
    const six = await settledTop(page);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await topOfText(page))?.offset).toBe(five.offset);

    await page.setViewportSize(OTHER_SIZES[2] ?? FIRST_SIZE);
    let small = await settledTop(page);
    for (let turn = 0; turn < 3; turn++) {
      const before = small.offset;
      await page.keyboard.press("ArrowRight");
      await expect.poll(async () => (await topOfText(page))?.offset ?? 0).toBeGreaterThan(before);
      small = await settledTop(page);
    }
    expect(small.section).toBe(five.section);

    await page.setViewportSize(FIRST_SIZE);
    const back = await settledTop(page);
    expect(back.section).toBe(five.section);
    expect(back.offset, "the page is past the one the walk began on").toBeGreaterThanOrEqual(six.offset);
    expect(back.offset, "the page holds the line that was on top").toBeLessThanOrEqual(small.offset);
    expect(small.offset - back.offset, "and it is that line's own page").toBeLessThan(six.offset - five.offset);
  });
});
