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

/** The four sizes with no wait between them, twice. More than one size arrives before the reader rests, and the first
 * line holds after each walk. */
async function fastWalks(page: Page, first: Place): Promise<void> {
  await page.evaluate(() => {
    const counted = window as unknown as { resizes: number };
    counted.resizes = 0;
    window.addEventListener("resize", () => (counted.resizes += 1));
  });
  for (const walk of [1, 2]) {
    await page.evaluate(() => {
      (window as unknown as { resizes: number }).resizes = 0;
    });
    for (const size of [...OTHER_SIZES, FIRST_SIZE]) await page.setViewportSize(size);
    await restsOn(page, first, `the top line after fast walk ${walk}`);
    const resizes = await page.evaluate(() => (window as unknown as { resizes: number }).resizes);
    expect(resizes, "the window changed its size more than once").toBeGreaterThan(1);
  }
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

/**
 * Where a saved place points, read by the rules of the format and not by the reader's own code: after the "!" every
 * even step is an element (step / 2, counted from one), an odd last step is the text between elements, and the number
 * after the colon counts characters in it.
 */
async function placeOfCfi(
  page: Page,
  cfi: string | null | undefined,
): Promise<{ section: string; offset: number } | null> {
  if (!cfi) return null;
  return page.evaluate((value) => {
    const inner = value
      .replace(/^epubcfi\(/, "")
      .replace(/\)$/, "")
      .replace(/\[[^\]]*\]/g, "");
    const [spine = "", path = ""] = inner.split("!");
    const section = String(Number(spine.split("/").filter(Boolean).at(-1) ?? 2) / 2 - 1);
    const doc = document.querySelector<HTMLIFrameElement>(
      `[data-reader-flow] .epub-view[ref="${section}"] iframe`,
    )?.contentDocument;
    if (!doc?.body) return null;
    const [steps = "", characters = "0"] = path.split(":");
    let node: Node | undefined = doc.documentElement;
    let text: Node | null = null;
    for (const step of steps.split("/").filter(Boolean).map(Number)) {
      if (!node) return null;
      if (step % 2 === 0) {
        node = (node as Element).children[step / 2 - 1];
        continue;
      }
      let elementsBefore = 0;
      for (const child of node.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) elementsBefore += 1;
        else if (child.nodeType === Node.TEXT_NODE && 2 * elementsBefore + 1 === step) {
          text = child;
          break;
        }
      }
    }
    const texts: Node[] = [];
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let next = walker.nextNode(); next; next = walker.nextNode()) texts.push(next);
    const index = text ? texts.indexOf(text) : -1;
    if (index === -1) return null;
    const before = texts.slice(0, index).reduce((sum, each) => sum + (each.textContent ?? "").length, 0);
    return { section, offset: before + Number(characters) };
  }, cfi);
}

/** Where a line is: whether the view shows it, and how many pixels its top is below the view's top edge. */
async function lineAt(page: Page, line: Place): Promise<{ shown: boolean; below: number } | null> {
  return page.evaluate(({ section, offset }) => {
    const view = document.querySelector("[data-reader-flow] .epub-container");
    const frame = document.querySelector<HTMLIFrameElement>(`[data-reader-flow] .epub-view[ref="${section}"] iframe`);
    const doc = frame?.contentDocument;
    if (!view || !frame || !doc?.body) return null;
    const box = view.getBoundingClientRect();
    const at = frame.getBoundingClientRect();
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let left = offset;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = (node.textContent ?? "").length;
      if (left >= length) {
        left -= length;
        continue;
      }
      const range = doc.createRange();
      range.setStart(node, left);
      range.setEnd(node, left + 1);
      const rect = range.getBoundingClientRect();
      const x = rect.left + at.left;
      const y = rect.top + at.top;
      return {
        shown: x >= box.left - 1 && x < box.right - 1 && rect.bottom + at.top > box.top + 1 && y < box.bottom,
        below: Math.round(y - box.top),
      };
    }
    return null;
  }, line);
}

/** The places the reader has saved and the server has taken, in the order they were answered. */
function savedPlaces(page: Page): (string | null)[] {
  const saved: (string | null)[] = [];
  page.on("response", (response) => {
    const request = response.request();
    if (request.method() !== "PATCH" || !response.ok()) return;
    if (!/\/library\/[^/]+\/progress$/.test(new URL(request.url()).pathname)) return;
    saved.push((request.postDataJSON() as { locator?: string | null }).locator ?? null);
  });
  return saved;
}

/** A new copy of the book in scroll view at the first size, so many views down, at rest. */
async function restInScroll(page: Page, baseURL: string, views: number): Promise<{ view: Locator; first: Place }> {
  await setPageMode(page, baseURL, "scroll");
  await page.setViewportSize(FIRST_SIZE);
  await upload(page, baseURL, EPUB);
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
  return { view, first };
}

async function switchView(page: Page, to: "paged" | "scroll"): Promise<void> {
  await page.keyboard.press("Shift");
  await page.getByRole("button", { name: `Switch to ${to} view` }).click();
  await expect(page.locator(`[data-reader-flow="${to}"] .epub-container`)).toBeVisible({ timeout: 20_000 });
}

/** The line is the first one of the view, and its top is on the view's top edge. */
async function restsOnTheEdge(page: Page, line: Place, message: string): Promise<void> {
  await restsOn(page, line, message);
  expect(Math.abs((await lineAt(page, line))?.below ?? NaN), `${message}, to the pixel`).toBeLessThanOrEqual(1);
}

test.describe("an EPUB's place in scroll view, saved, opened again and switched", () => {
  test.describe.configure({ timeout: 180_000 });
  test.afterEach(async ({ page, baseURL }) => {
    await setPageMode(page, baseURL ?? "", "paged");
    await removeBooks(page, baseURL ?? "", EPUB.title);
  });

  // Two views down the top edge cuts a paragraph's last line, where epub.js names the paragraph's start.
  for (const views of [2, 4]) {
    test(`the place saved is the top line, and the book opens on that line again, ${views} views down`, async ({
      page,
      baseURL,
    }) => {
      const saved = savedPlaces(page);
      const { view, first } = await restInScroll(page, baseURL ?? "", views);
      await expect
        .poll(async () => (await placeOfCfi(page, saved.at(-1)))?.offset, {
          timeout: 20_000,
          message: "the place saved is the first character of the top line",
        })
        .toBe(first.offset);

      await page.keyboard.press("Shift");
      await page.getByRole("button", { name: "Back to library" }).click();
      await page
        .getByRole("button", { name: `Open ${EPUB.title}` })
        .first()
        .click();
      await expect(view).toBeVisible({ timeout: 20_000 });
      await restsOnTheEdge(page, first, "the book opens on the line it was left at");
    });

    test(`the toolbar's switch to paged view and back keeps the line, ${views} views down`, async ({
      page,
      baseURL,
    }) => {
      const { first } = await restInScroll(page, baseURL ?? "", views);

      await switchView(page, "paged");
      await expect.soft
        .poll(async () => (await lineAt(page, first))?.shown, {
          timeout: 20_000,
          message: "paged view shows the page that holds the line",
        })
        .toBe(true);
      const paged = await settledTop(page);

      await switchView(page, "scroll");
      await restsOnTheEdge(page, paged, "scroll view rests on the first line of the paged view's page");
    });
  }

  test("a book opened at a saved place and read on keeps its page's first line when the view is switched", async ({
    page,
    baseURL,
  }) => {
    const base = baseURL ?? "";
    await page.setViewportSize(FIRST_SIZE);
    const book = await upload(page, base, EPUB);
    // The third paragraph of the first chapter: a heading of 9 characters and two paragraphs of 696 come before it.
    const stored = await page.context().request.patch(api(base, `/library/${book.id}/progress`), {
      headers: origin(base),
      data: { progress: 0.1, locator: "epubcfi(/6/2!/4/8/1:0)" },
    });
    expect(stored.ok(), "the saved place is stored").toBe(true);
    await openFromLibrary(page, EPUB.title);
    await expect
      .poll(async () => (await lineAt(page, { section: "0", offset: 1401, words: "" }))?.shown, {
        timeout: 20_000,
        message: "the book opens on the page of its saved place",
      })
      .toBe(true);

    let top = await settledTop(page);
    for (let turn = 0; turn < 2; turn++) {
      const before = top.offset;
      await page.keyboard.press("ArrowRight");
      await expect.poll(async () => (await topOfText(page))?.offset ?? 0).toBeGreaterThan(before);
      top = await settledTop(page);
    }

    await switchView(page, "scroll");
    await restsOnTheEdge(page, top, "scroll view rests on the first line of the page that was read");
  });

  // Two views down the top edge cuts a line, which is where showing a saved place moves the text by that line's part.
  test("a scroll rests where it was made: saving the place doesn't move the text", async ({ page, baseURL }) => {
    const saved = savedPlaces(page);
    const { view } = await restInScroll(page, baseURL ?? "", 2);
    const rested = await view.evaluate((el) => el.scrollTop);
    await expect.poll(() => saved.length, { timeout: 20_000, message: "the place is saved" }).toBeGreaterThan(0);
    await settledTop(page);
    expect(await view.evaluate((el) => el.scrollTop)).toBe(rested);
  });

  const PICTURE =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="HIGH"><rect width="300" height="HIGH" /></svg>';
  const PICTURES = [
    { name: "a page of only a picture", body: PICTURE.replaceAll("HIGH", "480"), height: 480, top: 0 },
    {
      name: "a picture at a chapter's end",
      body: `<p>Words.</p>${PICTURE.replaceAll("HIGH", "900")}`,
      height: 1000,
      top: 150,
    },
  ];
  for (const { name, body, height, top } of PICTURES) {
    test(`${name} is saved as its own chapter's place, not as the next chapter's`, async ({ page, baseURL }) => {
      const saved = savedPlaces(page);
      const { view } = await restInScroll(page, baseURL ?? "", 1);
      await view.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await expect(view.locator('.epub-view[ref="1"] iframe'), "the next chapter is loaded").toBeAttached();
      await settledTop(page);
      await view.evaluate(
        (el, picture) => {
          const chapter = el.querySelector<HTMLElement>('.epub-view[ref="0"]');
          const frame = chapter?.querySelector("iframe");
          if (!chapter || !frame?.contentDocument) return;
          frame.contentDocument.body.innerHTML = picture.body;
          for (const box of [chapter, frame]) box.style.height = `${picture.height}px`;
          el.scrollTop = picture.top;
        },
        { body, height, top },
      );
      await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(top);
      await expect.poll(async () => (await topOfText(page))?.section).toBe(height < 550 ? "1" : undefined);
      saved.length = 0;
      await view.evaluate((el) => el.scrollBy(0, 40));
      await expect
        .poll(() => saved.at(-1), { timeout: 20_000, message: "the place is saved" })
        .toMatch(/^epubcfi\(\/6\/2[[!]/);
    });
  }
});

test.describe("a move made at once after the window changed its size", () => {
  test.describe.configure({ timeout: 180_000 });
  test.afterEach(async ({ page, baseURL }) => {
    await setPageMode(page, baseURL ?? "", "paged");
    await removeBooks(page, baseURL ?? "", EPUB.title);
  });

  /** Presses a key with the resize itself, so before the reader has shown its kept place again. */
  async function pressWithResize(page: Page, key: string, on: string): Promise<void> {
    await page.evaluate(
      ([key, on]) => {
        const press = () =>
          document.querySelector(on ?? "")?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        window.addEventListener("resize", press, { once: true });
      },
      [key, on],
    );
    await page.setViewportSize(OTHER_SIZES[0] ?? FIRST_SIZE);
  }

  test("a page turned stays turned, by one page", async ({ page, baseURL }) => {
    await openAtPageFive(page, baseURL ?? "");
    const five = await settledTop(page);
    await pressWithResize(page, "ArrowRight", "body");
    await expect
      .poll(
        async () => {
          const { section, offset } = await settledTop(page);
          return section === five.section && offset > five.offset;
        },
        { timeout: 20_000, message: "the reader rests past its line, in the same chapter" },
      )
      .toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect
      .poll(async () => (await lineAt(page, five))?.shown, { message: "the page before it is the one with the line" })
      .toBe(true);
  });

  test("a view turned in scroll view stays turned, by one view", async ({ page, baseURL }) => {
    const { view, first } = await restInScroll(page, baseURL ?? "", 4);
    await pressWithResize(page, " ", "body");
    await expect
      .poll(
        async () => {
          await settledTop(page);
          const height = await view.evaluate((el) => el.clientHeight);
          return Math.abs(((await lineAt(page, first))?.below ?? NaN) + height);
        },
        { timeout: 20_000, message: "the line is one view above the top" },
      )
      .toBeLessThanOrEqual(1);
  });

  /** The reader rests on another line, and the line that was on top is that far above the view, by a line at most. */
  async function restsBelow(page: Page, line: Place, distance: number): Promise<void> {
    const LINE_PX = 33;
    await expect
      .poll(
        async () => {
          await settledTop(page);
          return Math.abs(((await lineAt(page, line))?.below ?? NaN) + distance);
        },
        { timeout: 20_000, message: `the line that was on top is ${distance} px above it` },
      )
      .toBeLessThanOrEqual(LINE_PX);
  }

  test("a wheel turned in scroll view is kept, and the place it leads to is saved", async ({ page, baseURL }) => {
    const saved = savedPlaces(page);
    const { first } = await restInScroll(page, baseURL ?? "", 4);
    await page.mouse.move(450, 300);
    await page.setViewportSize(OTHER_SIZES[0] ?? FIRST_SIZE);
    await page.mouse.wheel(0, 200);
    await page.mouse.wheel(0, 100);
    await restsBelow(page, first, 300);
    const top = await settledTop(page);
    await expect
      .poll(async () => (await placeOfCfi(page, saved.at(-1)))?.offset, { message: "the place saved is the top line" })
      .toBe(top.offset);

    await page.mouse.wheel(0, 100);
    await expect.poll(async () => (await topOfText(page))?.offset ?? 0).toBeGreaterThan(top.offset);
    const lower = await settledTop(page);
    await page.setViewportSize(FIRST_SIZE);
    await restsOn(page, lower, "a wheel turned at rest isn't counted at the next change of the size");
  });

  test.describe("with a finger", () => {
    test.use({ hasTouch: true });

    // The text comes twice: epub.js lays it out for the new size, and the kept place is shown in another one.
    for (const { when, texts } of [
      { when: "right after the change", texts: 0 },
      { when: "once the text is there for the second time", texts: 2 },
    ]) {
      test(`a slow drag in scroll view that starts ${when} is kept whole`, async ({ page, baseURL }) => {
        const { view, first } = await restInScroll(page, baseURL ?? "", 4);
        await view.evaluate((el) => {
          const counted = window as unknown as { textsLoaded: number };
          counted.textsLoaded = 0;
          el.addEventListener("load", () => (counted.textsLoaded += 1), true);
        });
        const client = await page.context().newCDPSession(page);
        const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
          client.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 450, y }] });
        await page.setViewportSize(OTHER_SIZES[0] ?? FIRST_SIZE);
        await page.waitForFunction((n) => (window as unknown as { textsLoaded: number }).textsLoaded >= n, texts);
        await touch("touchStart", 500);
        for (let y = 480; y >= 200; y -= 20) {
          await touch("touchMove", y);
          await page.waitForTimeout(50);
        }
        // At rest before it lifts, so the text doesn't run on.
        for (let i = 0; i < 3; i++) {
          await page.waitForTimeout(50);
          await touch("touchMove", 200);
        }
        await touch("touchEnd");
        await restsBelow(page, first, 300);
      });
    }
  });

  test("a page asked for by its number is shown", async ({ page, baseURL }) => {
    const pageField = await openAtPageFive(page, baseURL ?? "");
    const five = await settledTop(page);
    await pageField.fill("2");
    await pressWithResize(page, "Enter", 'input[aria-label^="Go to page"]');
    await expect
      .poll(async () => (await settledTop(page)).offset, { timeout: 20_000, message: "the reader rests on page 2" })
      .toBeLessThan(five.offset);
    await expect(pageField).toHaveValue("2", { timeout: 20_000 });
  });
});

interface StartByHand {
  hold: () => void;
  waiting: () => number;
  step: () => void;
  letGo: () => void;
}

/** From the next page that is loaded, epub.js's queue can be held back and let through one step at a time. It takes a
 * step a frame, and its frames are the ones whose code reads the queue. The rest of the page goes on by itself. */
async function takeStartInHand(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    let steps: FrameRequestCallback[] = [];
    let isHeld = false;
    window.requestAnimationFrame = (callback) => {
      if (!isHeld || !String(callback).includes("._q")) return request(callback);
      steps.push(callback);
      return 0;
    };
    const step = () => {
      const held = steps;
      steps = [];
      for (const callback of held) request(callback);
    };
    const letGo = () => {
      isHeld = false;
      step();
    };
    const byHand: StartByHand = { hold: () => (isHeld = true), waiting: () => steps.length, step, letGo };
    Object.assign(window, { startByHand: byHand });
  });
}

function byHand(page: Page, what: keyof StartByHand): Promise<number | void> {
  return page.evaluate((name) => (window as unknown as { startByHand: StartByHand }).startByHand[name](), what);
}

/** One step, and what it started has the time to ask for the next one. */
async function nextStep(page: Page): Promise<void> {
  await expect.poll(() => byHand(page, "waiting"), "epub.js asks for its next step").toBeGreaterThan(0);
  await byHand(page, "step");
  await page.waitForTimeout(200);
}

test.describe("a book that is closed while it starts", () => {
  test.afterEach(async ({ page, baseURL }) => {
    await setPageMode(page, baseURL ?? "", "paged");
    await removeBooks(page, baseURL ?? "", EPUB.title);
  });

  for (const mode of ["paged", "scroll"] as const) {
    test(`breaks nothing, after any of its first steps in ${mode} view`, async ({ page, baseURL }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      // What React catches while the reader closes goes to the console only.
      page.on("console", (message) => {
        const error = message.type() === "error" ? /TypeError: .*/.exec(message.text()) : null;
        if (error) errors.push(error[0]);
      });
      await takeStartInHand(page);
      await setPageMode(page, baseURL ?? "", mode);
      await upload(page, baseURL ?? "", EPUB);
      await page.goto("");
      const tile = page.getByRole("button", { name: `Open ${EPUB.title}` }).first();
      const text = page.locator(`[data-reader-flow="${mode}"] .epub-container`);

      let closed = 0;
      for (let hasPlace = false; !hasPlace; closed++) {
        await expect(tile).toBeVisible();
        await byHand(page, "hold");
        await tile.click();
        await expect.poll(() => byHand(page, "waiting"), "epub.js starts").toBeGreaterThan(0);
        for (let step = 0; step < closed; step++) await nextStep(page);
        hasPlace = (await text.count()) > 0;
        await page.goBack();
        await expect(page.locator("[data-reader-flow]")).toHaveCount(0);
        await byHand(page, "letGo");
        await page.waitForTimeout(200);
        expect.soft(errors.splice(0), `closed after ${closed} steps`).toEqual([]);
      }
      expect(closed, "it was closed before its text had a place on the page").toBeGreaterThan(2);

      await tile.click();
      await expect(text).toBeVisible({ timeout: 20_000 });
      await settledTop(page);
      expect(errors, "and it opens after all of them").toEqual([]);
    });
  }
});
