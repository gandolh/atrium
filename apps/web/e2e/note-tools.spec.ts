import { randomUUID } from "node:crypto";

import type { Locator, Page } from "@playwright/test";

import { apiJson, expect, test } from "./fixtures";

interface Control {
  role: "button" | "radio";
  name: string;
}

const LANDSCAPE_REFUSED = "Writing in the lower half would fall off a landscape page. Add a new page for landscape.";

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function sheet(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..");
}

// The header and the tools: the block that stays at the top of the screen while the page scrolls.
function bar(page: Page): Locator {
  return page.getByRole("textbox", { name: "Note title" }).locator("xpath=ancestor::header/..");
}

// The tools' own block under the header, in either shape.
function toolbar(page: Page): Locator {
  return page.getByRole("radiogroup", { name: "Tool" }).locator("xpath=ancestor::*[parent::*[header]][1]");
}

function moreTools(page: Page): Locator {
  return page.getByRole("button", { name: "More tools" });
}

function fewerTools(page: Page): Locator {
  return page.getByRole("button", { name: "Fewer tools" });
}

function colours(page: Page): Locator {
  return page.getByRole("radiogroup", { name: "Color" });
}

let noteId = "";
let title = "";

async function openNewNote(page: Page, baseURL: string): Promise<void> {
  title = `Tools ${randomUUID().slice(0, 8)}`;
  const created = await page.context().request.post(api(baseURL, "/notes"), {
    headers: { Origin: new URL(baseURL).origin },
    data: { title },
  });
  expect(created.ok(), "the note is created").toBe(true);
  noteId = ((await created.json()) as { id: string }).id;
  await openFromList(page);
}

async function openFromList(page: Page): Promise<void> {
  await page.goto("notes");
  await page.getByRole("button", { name: `Open ${title}` }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
  await expect(sheet(page)).toBeVisible();
}

async function expectFolded(page: Page): Promise<void> {
  await expect(moreTools(page)).toHaveAttribute("aria-expanded", "false");
  await expect(colours(page)).toHaveCount(0);
}

async function unfold(page: Page): Promise<void> {
  await moreTools(page).tap();
  await expect(fewerTools(page)).toHaveAttribute("aria-expanded", "true");
  await expect(colours(page)).toBeVisible();
}

// A finger on the page, at a place given in page widths from the sheet's top left corner.
async function touchSheet(page: Page, x: number, y: number): Promise<void> {
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("no sheet");
  await page.touchscreen.tap(box.x + x * box.width, box.y + y * box.width);
}

async function focused(page: Page): Promise<{ name: string; role: string | null; inBar: boolean }> {
  return page.evaluate(() => {
    const at = document.activeElement;
    const block = document.querySelector('input[aria-label="Note title"]')?.closest("header")?.parentElement;
    return {
      name: (at?.getAttribute("aria-label") ?? at?.textContent ?? "").trim(),
      role: at?.getAttribute("role") ?? null,
      inBar: Boolean(at && block?.contains(at)),
    };
  });
}

test.describe.configure({ timeout: 90_000 });

test.afterEach(async ({ page, baseURL }) => {
  await page
    .context()
    .request.delete(api(baseURL ?? "", `/notes/${noteId}`), { headers: { Origin: new URL(baseURL ?? "").origin } });
});

test.describe("the note tools on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("they are folded when a note opens, after a reload and when it is opened again", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    await expectFolded(page);
    await unfold(page);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
    await expectFolded(page);
    await unfold(page);
    await openFromList(page);
    await expectFolded(page);
  });

  test("the header and the folded tools take 200 px or less, and the page starts right under them", async ({
    page,
    baseURL,
  }) => {
    await openNewNote(page, baseURL ?? "");
    await expectFolded(page);
    const block = await bar(page).boundingBox();
    const paper = await sheet(page).boundingBox();
    if (!block || !paper) throw new Error("nothing to measure");
    expect(block.y).toBe(0);
    expect(block.height).toBeLessThanOrEqual(200);
    // The page keeps the 24 px of air it has above it today, and nothing else lies between.
    expect(paper.y - block.height).toBeGreaterThanOrEqual(0);
    expect(paper.y - block.height).toBeLessThanOrEqual(24);
  });

  test("unfolding lays the tools over the page, and the page stays where it was", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    const before = await sheet(page).boundingBox();
    await unfold(page);
    const after = await sheet(page).boundingBox();
    const last = await page.getByRole("button", { name: "Handwriting to text" }).boundingBox();
    if (!before || !after || !last) throw new Error("nothing to measure");
    expect(after.y).toBe(before.y);
    expect(after.height).toBe(before.height);
    expect(last.y + last.height).toBeGreaterThan(after.y);
  });

  test("choosing a colour and then a thickness leaves them unfolded", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    await unfold(page);
    await page.getByRole("radio", { name: "Blue" }).tap();
    await expect(page.getByRole("radio", { name: "Blue" })).toBeChecked();
    await expect(fewerTools(page)).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("radio", { name: "Thickness 3" }).tap();
    await expect(page.getByRole("radio", { name: "Thickness 3" })).toBeChecked();
    await expect(fewerTools(page)).toHaveAttribute("aria-expanded", "true");
    await expect(colours(page)).toBeVisible();
  });

  test("a finger down on the page folds them", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    await unfold(page);
    await touchSheet(page, 0.5, 1.1);
    await expectFolded(page);
  });

  test("Escape folds them and puts the focus on the button", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    await moreTools(page).focus();
    await page.keyboard.press("Enter");
    await expect(colours(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(colours(page).locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expectFolded(page);
    await expect(moreTools(page)).toBeFocused();
  });

  test("the reader's message stays on the screen while they are folded", async ({ page, baseURL }) => {
    let letGo = () => undefined as void;
    const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
    // The reader never finishes loading here, so its first message stays for as long as the test looks.
    await page.route(/reader\.worker|latin-rec/, async (route) => {
      await isLetGo;
      await route.abort();
    });
    await openNewNote(page, baseURL ?? "");
    // Both lines are there before they have anything to say: a line that appears with its words is not read out.
    await expect(toolbar(page).getByRole("status")).toHaveCount(2);
    await unfold(page);
    await page.getByRole("button", { name: "Handwriting to text" }).tap();
    const message = toolbar(page).getByRole("status").filter({ hasText: "handwriting reader" });
    await expect(message).toBeVisible();
    await touchSheet(page, 0.5, 1.1);
    await expectFolded(page);
    await expect(message).toBeVisible();
    await expect(message).toBeInViewport({ ratio: 1 });
    letGo();
  });

  test("folded, the button says that handwriting to text is on, also after a reload", async ({ page, baseURL }) => {
    // The reader never arrives here: only the switch is looked at.
    await page.route(/reader\.worker|latin-rec/, () => undefined);
    await openNewNote(page, baseURL ?? "");
    await expect(moreTools(page)).toHaveAccessibleName("More tools");
    const idle = await moreTools(page).evaluate((button) => getComputedStyle(button).color);
    await unfold(page);
    await page.getByRole("button", { name: "Handwriting to text" }).tap();
    await fewerTools(page).tap();
    await expect(moreTools(page)).toHaveAccessibleName("More tools, handwriting to text is on");
    await expect(moreTools(page)).not.toHaveCSS("color", idle);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
    await expectFolded(page);
    await expect(moreTools(page)).toHaveAccessibleName("More tools, handwriting to text is on");
    await unfold(page);
    await page.getByRole("button", { name: "Handwriting to text" }).tap();
    await fewerTools(page).tap();
    await expect(moreTools(page)).toHaveAccessibleName("More tools");
  });

  for (const width of [390, 360]) {
    test(`a message of two lines that comes while a line is drawn at ${width} px covers and moves nothing`, async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      let refuse = () => undefined as void;
      const isRefused = new Promise<void>((resolve) => (refuse = resolve));
      // The reader is refused once, while the line is drawn. Asked for again, it never arrives.
      let asked = 0;
      await page.route(/reader\.worker/, async (route) => {
        if (asked++ > 0) return;
        await isRefused;
        await route.abort();
      });
      await openNewNote(page, baseURL ?? "");
      const before = await sheet(page).boundingBox();
      if (!before) throw new Error("no sheet");
      await unfold(page);
      await page.getByRole("button", { name: "Handwriting to text" }).tap();
      await fewerTools(page).tap();
      await expectFolded(page);

      const y = before.y + 0.5 * before.width;
      await page.mouse.move(before.x + 0.2 * before.width, y);
      await page.mouse.down();
      await page.mouse.move(before.x + 0.4 * before.width, y, { steps: 10 });
      refuse();
      const message = toolbar(page).getByRole("status").filter({ hasText: "The handwriting reader didn't load" });
      await expect(message).toBeInViewport({ ratio: 1 });
      const during = await sheet(page).boundingBox();
      const words = await message.boundingBox();
      const tools = await page.getByRole("radiogroup", { name: "Tool" }).boundingBox();
      await page.mouse.move(before.x + 0.8 * before.width, y, { steps: 10 });
      await page.mouse.up();

      if (!during || !words || !tools) throw new Error("nothing to measure");
      expect(words.height, "the message has two lines of 16 px").toBe(32);
      expect(words.y, "the message starts under the buttons").toBeGreaterThanOrEqual(tools.y + tools.height);
      expect(words.y + words.height, "the message ends above the page").toBeLessThanOrEqual(during.y);
      expect(during.y).toBe(before.y);

      const drawn = async () => {
        const note = await apiJson<{ pages: { strokes: { points: number[][] }[] }[] }>(
          page,
          baseURL ?? "",
          `/notes/${noteId}`,
        );
        return note.pages[0]?.strokes[0]?.points ?? [];
      };
      await page.keyboard.press("Control+s");
      await expect.poll(async () => (await drawn()).length).toBeGreaterThan(10);
      const heights = (await drawn()).map((point) => point[1] ?? 0);
      expect(Math.max(...heights) - Math.min(...heights), "the line is straight").toBeLessThan(0.001);

      // The switch takes the message away: on, which asks for the reader once more, and off.
      await unfold(page);
      await page.getByRole("button", { name: "Handwriting to text" }).tap();
      await page.getByRole("button", { name: "Handwriting to text" }).tap();
      await fewerTools(page).tap();
      await expect(message).toHaveCount(0);
      await expect.poll(async () => (await sheet(page).boundingBox())?.y).toBe(before.y);
    });
  }

  test("the reason a page can't turn landscape stays on the screen while they are folded", async ({
    page,
    baseURL,
  }) => {
    await openNewNote(page, baseURL ?? "");
    // A dot in the lower half, which a landscape page would lose.
    await touchSheet(page, 0.5, 1.2);
    await unfold(page);
    // The button says it is refused, so the tap doesn't wait for it to become enabled.
    await page.getByRole("radio", { name: "Landscape page" }).tap({ force: true });
    const message = toolbar(page).getByRole("status").filter({ hasText: LANDSCAPE_REFUSED });
    await expect(message).toBeVisible();
    await touchSheet(page, 0.5, 1.1);
    await expectFolded(page);
    await expect(message).toBeVisible();
    await expect(message).toBeInViewport({ ratio: 1 });
  });

  test("every tool of the wide toolbar is reached at 360 px, by a tap and by the keyboard", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await openNewNote(page, baseURL ?? "");
    // Three pages with the middle one open, so that neither page button is switched off.
    await page.getByRole("button", { name: "Add page" }).click();
    await page.getByRole("button", { name: "Add page" }).click();
    await page.getByRole("button", { name: "Previous page" }).click();
    await expect(page.getByLabel("Page 2 of 3")).toBeVisible();
    const wide = await page
      .getByRole("radiogroup", { name: "Tool" })
      .locator("xpath=..")
      .locator('button, [role="radio"]')
      .evaluateAll((all) =>
        all.map((one) => ({
          role: one.getAttribute("role") === "radio" ? "radio" : "button",
          name: (one.getAttribute("aria-label") ?? one.textContent ?? "").trim(),
        })),
      );
    const tools = wide as Control[];
    // Pen and its nibs, three more tools, the reader, five inks and a custom one, three widths, three papers, two
    // orientations and three page buttons were there on 2026-12-24. Fewer than twenty means the list wasn't read.
    expect(tools.length).toBeGreaterThanOrEqual(20);
    expect(tools.every((tool) => tool.name !== "")).toBe(true);

    await page.setViewportSize({ width: 360, height: 800 });
    await expectFolded(page);
    await unfold(page);
    for (const tool of tools) {
      const control = page.getByRole(tool.role, { name: tool.name, exact: true });
      await expect(control, `${tool.name} is on the screen`).toBeInViewport({ ratio: 1 });
      await control.tap({ trial: true });
    }

    await page.getByRole("textbox", { name: "Note title" }).tap();
    await expectFolded(page);
    const reached: string[] = [];
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press("Tab");
      const at = await focused(page);
      if (!at.inBar) break;
      reached.push(at.name);
      if (at.name === "More tools") {
        await page.keyboard.press("Enter");
        await expect(colours(page)).toBeVisible();
      }
      if (at.role !== "radio") continue;
      for (const key of ["ArrowRight", "ArrowLeft"]) {
        for (let turn = 0; turn < 6; turn++) {
          await page.keyboard.press(key);
          reached.push((await focused(page)).name);
        }
      }
    }
    expect(reached).toContain("More tools");
    for (const tool of tools) expect(reached, `${tool.name} is reached with the keyboard`).toContain(tool.name);
  });
});

// In Spanish the time is longer: "02:39 p.m.".
for (const locale of ["en-US", "es-MX"]) {
  test.describe(`the note's header on a small phone, ${locale}`, () => {
    test.use({ hasTouch: true, viewport: { width: 360, height: 800 }, locale });

    test("at 360 px Save stands beside Undo when the note is saved, not yet saved and refused", async ({
      page,
      baseURL,
    }) => {
      // One time for every run, because the label is as wide as its digits.
      await page.route(/\/atrium-api\/notes\/[^/?]+$/, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const answer = await route.fetch();
        const note = (await answer.json()) as object;
        await route.fulfill({ response: answer, json: { ...note, updatedAt: "2026-12-26T20:08:00.000Z" } });
      });
      await openNewNote(page, baseURL ?? "");
      const undo = page.getByRole("button", { name: "Undo" });
      const expectTwoRows = async (save: Locator, toolsEnd: number) => {
        await expect(save).toBeVisible();
        const [first, last, block] = await Promise.all([
          undo.boundingBox(),
          save.boundingBox(),
          bar(page).boundingBox(),
        ]);
        if (!first || !last || !block) throw new Error("nothing to measure");
        expect(last.y, "Save is on Undo's row").toBe(first.y);
        expect(last.height).toBe(44);
        expect(last.x + last.width, "Save ends where the row does").toBeCloseTo(344, 0);
        expect(block.y + block.height, "the bottom of the note tools").toBeLessThanOrEqual(toolsEnd);
      };
      await expectTwoRows(page.getByRole("button", { name: /^Saved \d\d:08/ }), 184);

      let refuse = () => undefined as void;
      const isRefused = new Promise<void>((resolve) => (refuse = resolve));
      await page.route(/\/atrium-api\/notes\/[^/?]+$/, async (route) => {
        if (route.request().method() !== "PATCH") return route.fallback();
        await isRefused;
        await route.fulfill({ status: 503, json: { error: "UNAVAILABLE" } });
      });
      // The browser's clock stands still, so the note stays unsaved for as long as the test looks.
      await page.clock.install();
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await touchSheet(page, 0.5, 0.5);
      await expectTwoRows(page.getByRole("button", { name: "Save", exact: true }), 184);
      await page.clock.runFor(1000);
      await expectTwoRows(page.getByRole("button", { name: "Saving…" }), 184);
      await page.clock.resume();
      refuse();
      const words = bar(page).getByText("Not saved, retrying");
      await expect(words).toBeVisible();
      await expectTwoRows(page.getByRole("button", { name: "Save", exact: true }), 204);
      const said = await words.evaluate((line) => {
        const text = document.createRange();
        text.selectNodeContents(line);
        const { top, right } = text.getBoundingClientRect();
        return { top, right };
      });
      const pressed = await page.getByRole("button", { name: "Save", exact: true }).boundingBox();
      expect(said.top, "the words stand under Save").toBeGreaterThanOrEqual((pressed?.y ?? Infinity) + 44);
      expect(said.right, "and end where it does").toBeCloseTo(344, 0);
    });
  });
}

test.describe("the note tools from 768 px up", () => {
  test.use({ hasTouch: true, viewport: { width: 768, height: 1024 } });

  test("nothing of the fold is there", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    await expect(colours(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Handwriting to text" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add page" })).toBeVisible();
    await expect(moreTools(page)).toHaveCount(0);
    await expect(fewerTools(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Color and thickness" })).toHaveCount(0);
    for (const word of ["Color", "Thickness", "Pages", "Paper"]) {
      await expect(bar(page).getByText(word, { exact: true })).toHaveCount(0);
    }
  });
});
