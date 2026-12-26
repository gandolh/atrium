import { randomUUID } from "node:crypto";

import type { CDPSession, Locator, Page } from "@playwright/test";

import { apiJson, expect, test } from "./fixtures";

interface SavedNote {
  pages: { strokes: { tool: string; points: unknown[] }[]; texts: { text: string }[] }[];
}

type Point = [number, number];

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function sheet(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..");
}

function inkPaths(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden]) path');
}

let noteId = "";
let title = "";

async function openNewNote(page: Page, baseURL: string): Promise<void> {
  title = `Marks ${randomUUID().slice(0, 8)}`;
  const created = await page.context().request.post(api(baseURL, "/notes"), {
    headers: { Origin: new URL(baseURL).origin },
    data: { title },
  });
  expect(created.ok(), "the note is created").toBe(true);
  noteId = ((await created.json()) as { id: string }).id;
  await page.goto("notes");
  await openFromList(page);
}

async function openFromList(page: Page): Promise<void> {
  await page.getByRole("button", { name: `Open ${title}` }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
}

async function saved(page: Page, baseURL: string): Promise<SavedNote["pages"][number]> {
  const note = await apiJson<SavedNote>(page, baseURL, `/notes/${noteId}`);
  return note.pages[0] ?? { strokes: [], texts: [] };
}

async function saveNow(page: Page): Promise<void> {
  await page.keyboard.press("Control+s");
}

// Real touch points, so that a second finger reaches the page's own gesture handling.
async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", points: Point[]): Promise<void> {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
}

async function twoFingers(page: Page, first: [Point, Point], second: [Point, Point]): Promise<void> {
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("no sheet");
  const at = ([x, y]: Point): Point => [box.x + x * box.width, box.y + y * box.width];
  const between = (from: Point, to: Point, t: number) =>
    at([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
  const cdp = await page.context().newCDPSession(page);
  await touch(cdp, "touchStart", [at(first[0])]);
  await touch(cdp, "touchStart", [at(first[0]), at(second[0])]);
  for (let step = 1; step <= 10; step++) {
    await touch(cdp, "touchMove", [between(first[0], first[1], step / 10), between(second[0], second[1], step / 10)]);
  }
  await touch(cdp, "touchEnd", []);
  await cdp.detach();
}

async function tap(page: Page, x: number, y: number): Promise<void> {
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("no sheet");
  await page.touchscreen.tap(box.x + x * box.width, box.y + y * box.width);
}

test.describe.configure({ timeout: 90_000 });

test.afterEach(async ({ page, baseURL }) => {
  await page
    .context()
    .request.delete(api(baseURL ?? "", `/notes/${noteId}`), { headers: { Origin: new URL(baseURL ?? "").origin } });
});

test.describe("marks on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 800 } });

  for (const tool of ["pen", "highlighter"] as const) {
    test(`a tap with the ${tool} leaves one stroke of one point, and Undo removes it`, async ({ page, baseURL }) => {
      await openNewNote(page, baseURL ?? "");
      if (tool === "highlighter") await page.getByRole("radio", { name: "Highlighter" }).click();
      await tap(page, 0.3, 0.3);
      await expect(inkPaths(page).first()).toBeVisible();
      await saveNow(page);
      await expect
        .poll(async () => (await saved(page, baseURL ?? "")).strokes.map((s) => [s.tool, s.points.length]))
        .toEqual([[tool, 1]]);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(inkPaths(page)).toHaveCount(0);
    });
  }

  const gestures: { name: string; first: [Point, Point]; second: [Point, Point] }[] = [
    {
      name: "a pinch",
      first: [
        [0.4, 0.5],
        [0.2, 0.3],
      ],
      second: [
        [0.6, 0.7],
        [0.8, 0.9],
      ],
    },
    {
      name: "a two-finger pan",
      first: [
        [0.3, 0.5],
        [0.3, 0.2],
      ],
      second: [
        [0.6, 0.5],
        [0.6, 0.2],
      ],
    },
  ];
  for (const gesture of gestures) {
    test(`${gesture.name} leaves no dot`, async ({ page, baseURL }) => {
      await openNewNote(page, baseURL ?? "");
      // The tap's dot is the only mark, before the gesture and after it.
      await tap(page, 0.3, 0.3);
      await expect(inkPaths(page)).toHaveCount(1);
      await twoFingers(page, gesture.first, gesture.second);
      await expect(inkPaths(page)).toHaveCount(1);
      await saveNow(page);
      await expect.poll(async () => (await saved(page, baseURL ?? "")).strokes.length).toBe(1);
    });
  }

  test("Reset zoom stands above the bottom bar, and a tap on it takes the zoom back", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    const whole = await sheet(page).boundingBox();
    const [pinch] = gestures;
    if (!pinch || !whole) throw new Error("nothing to pinch");
    await twoFingers(page, pinch.first, pinch.second);
    const reset = page.getByRole("button", { name: "Reset zoom" });
    await expect(reset).toBeVisible();
    expect((await sheet(page).boundingBox())?.width).toBeGreaterThan(whole.width * 1.2);
    // Not a tap by force: it fails when something else lies over the button.
    await reset.tap({ timeout: 5000 });
    await expect(reset).toHaveCount(0);
    // The page goes back to its size in a short movement.
    await expect
      .poll(async () => Math.round((await sheet(page).boundingBox())?.width ?? 0))
      .toBe(Math.round(whole.width));
  });

  test("Reset zoom is 44 px high and clear of the bottom bar", async ({ page, baseURL }) => {
    await openNewNote(page, baseURL ?? "");
    const [pinch] = gestures;
    if (!pinch) throw new Error("nothing to pinch");
    await twoFingers(page, pinch.first, pinch.second);
    const reset = await page.getByRole("button", { name: "Reset zoom" }).boundingBox();
    const bar = await page.getByRole("navigation", { name: "Places" }).last().boundingBox();
    if (!reset || !bar) throw new Error("nothing to measure");
    expect(reset.height).toBe(44);
    // 16 px over the bar's 64, and the bar has a line of 1 px on top.
    expect(bar.y - (reset.y + reset.height)).toBe(15);
  });
});

async function linesShown(field: Locator): Promise<{ lines: number; hidden: number }> {
  return field.evaluate((el: HTMLTextAreaElement) => ({
    lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
    hidden: el.scrollHeight - el.clientHeight,
  }));
}

for (const width of [390, 1280]) {
  test(`a box with three lines is three lines high at ${width} px, also after a reload`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 800 });
    await openNewNote(page, baseURL ?? "");
    await page.getByRole("radio", { name: "Text" }).click();
    await sheet(page).click({ position: { x: 60, y: 90 } });
    const field = page.getByPlaceholder("Type…");
    await field.fill("one\ntwo\nthree");
    await expect.poll(() => linesShown(field)).toEqual({ lines: 3, hidden: 0 });
    await saveNow(page);
    await expect.poll(async () => (await saved(page, baseURL ?? "")).texts[0]?.text).toBe("one\ntwo\nthree");

    await page.reload();
    const kept = page.locator("[data-textbox] textarea");
    await expect(kept.or(page.getByRole("button", { name: `Open ${title}` }))).toBeVisible();
    if (!(await kept.isVisible())) await openFromList(page);
    await expect.poll(() => linesShown(kept)).toEqual({ lines: 3, hidden: 0 });

    // The font follows the sheet's width, so the box is measured again.
    await page.setViewportSize({ width: width === 390 ? 1280 : 390, height: 800 });
    await expect.poll(() => linesShown(kept)).toEqual({ lines: 3, hidden: 0 });
  });
}
