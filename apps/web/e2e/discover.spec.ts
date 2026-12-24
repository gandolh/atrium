import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const SENTENCE = "The server didn't answer. Try again.";

/** A catalog of three pages of 32, answering for whatever was asked. */
async function stubPages(page: Page, { twice = false }: { twice?: boolean } = {}) {
  const asked: string[] = [];
  const state = { failSecond: false, hold: null as Promise<void> | null };
  await page.route("**/catalog/gutenberg**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const n = Number(params.get("page") ?? 1);
    const asks = ["q", "topic", "languages"].map((k) => params.get(k) ?? "").join("/");
    asked.push(`${asks}#${n}`);
    if (n === 2 && state.failSecond) return route.fulfill({ status: 500, json: { error: "INTERNAL" } });
    if (n > 1 && state.hold) await state.hold;
    const results = Array.from({ length: 32 }, (_, i) => {
      const at = (n - 1) * 32 + i + 1;
      const id = twice && n === 2 && i === 0 ? 1 : at;
      return {
        id: 800_000 + id,
        title: `Invented ${asks} ${id}`,
        authors: ["Made Up"],
        subjects: [],
        languages: ["en"],
        coverUrl: null,
        downloadCount: 1000 - id,
        epubAvailable: true,
      };
    });
    return route.fulfill({ json: { results, count: 96, nextPage: n < 3 ? n + 1 : null } });
  });
  return { asked, state };
}

const region = (page: Page) => page.getByRole("region", { name: "Catalog results" });
const titles = (page: Page) => region(page).locator("p[title].font-display");
const more = (page: Page) => region(page).getByRole("button", { name: /^(More|Loading…)$/ });

test("More puts 32 books after the ones you had, and the page stays where it was", async ({ page }) => {
  await stubPages(page);
  await page.goto("discover");
  await expect(titles(page)).toHaveCount(32);
  const before = await titles(page).allTextContents();

  await more(page).scrollIntoViewIfNeeded();
  const at = await page.evaluate(() => window.scrollY);
  await more(page).click();
  await expect(titles(page)).toHaveCount(64);

  expect((await titles(page).allTextContents()).slice(0, 32)).toEqual(before);
  expect(await page.evaluate(() => window.scrollY)).toBe(at);
  await expect(page.getByRole("heading", { name: "Popular on Project Gutenberg" })).toBeVisible();
  expect(page.url()).not.toContain("page=");
});

test("Enter on More twice keeps the focus on it, and it goes after the last page", async ({ page }) => {
  const { asked, state } = await stubPages(page);
  await page.goto("discover");
  await expect(titles(page)).toHaveCount(32);

  let release = () => {};
  state.hold = new Promise<void>((done) => (release = done));
  await more(page).focus();
  await page.keyboard.press("Enter");
  await expect(more(page)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  await expect(more(page)).toBeFocused();
  await expect(region(page).getByText("Searching…")).toHaveCount(0);
  await expect(titles(page).first().locator("xpath=ancestor::div[contains(@class,'grid')]")).not.toHaveClass(
    /opacity-50/,
  );
  state.hold = null;
  release();
  await expect(titles(page)).toHaveCount(64);
  expect(asked.filter((a) => a.endsWith("#2"))).toHaveLength(1);

  await expect(more(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(titles(page)).toHaveCount(96);
  await expect(more(page)).toHaveCount(0);
});

test("when the second page fails the books stay, and More then loads it", async ({ page }) => {
  await page.clock.install();
  const { state } = await stubPages(page);
  await page.goto("discover");
  await expect(titles(page)).toHaveCount(32);

  state.failSecond = true;
  await more(page).click();
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(region(page).getByText(SENTENCE)).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(titles(page)).toHaveCount(32);
  await expect(more(page)).toHaveText("More");

  state.failSecond = false;
  await more(page).click();
  await expect(titles(page)).toHaveCount(64);
  await expect(region(page).getByText(SENTENCE)).toHaveCount(0);
});

test("a book that comes twice is shown once", async ({ page }) => {
  await stubPages(page, { twice: true });
  await page.goto("discover");
  await more(page).click();
  await expect(titles(page)).toHaveCount(63);
  await expect(region(page).getByTitle("Invented //en 1", { exact: true })).toHaveCount(1);
});

test("a new search, topic or language starts with one page", async ({ page }) => {
  await stubPages(page);
  await page.goto("discover");

  for (const change of [
    () => page.getByRole("searchbox").fill("lamp"),
    () => page.getByLabel("Topic").selectOption("Poetry"),
    () => page.getByLabel("Language").selectOption("fr"),
  ]) {
    await more(page).click();
    await expect(titles(page)).toHaveCount(64);
    const shown = await titles(page).first().textContent();
    await change();
    await expect(titles(page).first()).not.toHaveText(shown ?? "");
    await expect(titles(page)).toHaveCount(32);
  }
});

test("an old address with a page number opens the first page", async ({ page }) => {
  const { asked } = await stubPages(page);
  await page.goto("discover?page=3");
  await expect(titles(page)).toHaveCount(32);
  await expect(titles(page).first()).toHaveText("Invented //en 1");
  await expect(page.getByRole("heading", { name: "Popular on Project Gutenberg" })).toBeVisible();
  expect(asked).toEqual(["//en#1"]);
});

test("coming back to the tab asks for no page again", async ({ page }) => {
  await page.clock.install();
  const { asked } = await stubPages(page);
  await page.goto("discover");
  await more(page).click();
  await expect(titles(page)).toHaveCount(64);

  await page.clock.fastForward("10:00");
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.clock.runFor(1_000);
  await page.getByLabel("Topic").selectOption("Poetry");
  await expect(titles(page).first()).toContainText("Poetry");
  expect(asked.map((a) => a.split("#")[1])).toEqual(["1", "2", "1"]);
});
