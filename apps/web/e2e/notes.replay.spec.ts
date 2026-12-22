import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

// The paths came out of the model in .claude/skills/verify-notes, except the last one, which came from reading.
// `test.fail()` stands right before the rule that breaks: the steps above it must work, and once the rule holds the
// test turns red and the line goes.

interface SavedNote {
  id: string;
  title: string;
  pages: { strokes: unknown[]; texts: { text: string }[] }[];
}

const NOTE = "Replay note";
const OTHER = "Replay other note";

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function origin(baseURL: string): Record<string, string> {
  return { Origin: new URL(baseURL).origin };
}

async function createNote(page: Page, baseURL: string, title: string): Promise<string> {
  const created = await page.context().request.post(api(baseURL, "/notes"), {
    headers: origin(baseURL),
    data: { title },
  });
  expect(created.ok(), `“${title}” is created`).toBe(true);
  return ((await created.json()) as { id: string }).id;
}

async function savedNote(page: Page, baseURL: string, id: string): Promise<SavedNote> {
  return (await (await page.context().request.get(api(baseURL, `/notes/${id}`))).json()) as SavedNote;
}

function titleOf(page: Page): Locator {
  return page.getByRole("textbox", { name: "Note title" });
}

function banner(page: Page): Locator {
  return page.getByRole("region", { name: "Recovered unsaved changes" });
}

async function drawLine(page: Page): Promise<void> {
  const box = await page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..").boundingBox();
  if (!box) throw new Error("no sheet");
  await page.mouse.move(box.x + 0.2 * box.width, box.y + 0.2 * box.width);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.7 * box.width, box.y + 0.3 * box.width, { steps: 12 });
  await page.mouse.up();
}

async function serverIsAway(page: Page): Promise<void> {
  await page.route("**/notes/*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
}

async function typeTitleThatIsNotSaved(page: Page, title: string): Promise<void> {
  const refused = page.waitForEvent("requestfailed", (r) => r.method() === "PATCH");
  await titleOf(page).fill(title);
  await refused;
  await expect(page.getByText("Not saved, retrying")).toBeVisible();
}

test.describe.configure({ timeout: 90_000 });

test.describe("a note keeps what was written", () => {
  const made: string[] = [];
  const note = async (page: Page, baseURL: string, title: string) => {
    const id = await createNote(page, baseURL, title);
    made.push(id);
    return id;
  };

  test.afterEach(async ({ page, baseURL }) => {
    for (const id of made.splice(0))
      await page.context().request.delete(api(baseURL ?? "", `/notes/${id}`), { headers: origin(baseURL ?? "") });
  });

  test("a note opened again within five minutes keeps what another device wrote meanwhile", async ({
    page,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto("notes");
    await page.getByRole("button", { name: `Open ${NOTE}` }).click();
    await expect(titleOf(page)).toHaveValue(NOTE);
    await page.getByRole("button", { name: "Back to notes" }).click();

    const text = { id: "t1", x: 0.1, y: 0.6, w: 0.5, size: 0.03, text: "Lamp oil" };
    const elsewhere = await page.context().request.patch(api(baseURL ?? "", `/notes/${id}`), {
      headers: origin(baseURL ?? ""),
      data: { title: NOTE, pages: [{ strokes: [], texts: [text] }] },
    });
    expect(elsewhere.ok(), "the other device saves").toBe(true);

    await page.getByRole("button", { name: `Open ${NOTE}` }).click();
    await drawLine(page);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(1);

    test.fail();
    expect((await savedNote(page, baseURL ?? "", id)).pages[0]?.texts.map((t) => t.text)).toEqual(["Lamp oil"]);
  });

  test("a title typed back to what it was is saved too", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    let saves = 0;
    page.on("request", (r) => {
      if (r.method() === "PATCH") saves += 1;
    });
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    await page.getByRole("button", { name: "Back to notes" }).click();
    await page.waitForTimeout(1_500);
    expect(saves, "opening a note and leaving it saves nothing").toBe(0);

    await page.goto(`notes?note=${id}`);
    await titleOf(page).fill("Something else");
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Something else");

    await titleOf(page).fill(NOTE);
    await page.waitForTimeout(6_000);
    await expect(page.getByRole("button", { name: /^Saved/ })).toBeVisible();

    expect((await savedNote(page, baseURL ?? "", id)).title).toBe(NOTE);
  });

  test("text typed while a recovered copy is on offer is kept in the browser", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await serverIsAway(page);
    await page.goto(`notes?note=${id}`);
    await typeTitleThatIsNotSaved(page, "First try");
    await page.reload();
    await expect(banner(page)).toBeVisible();

    await typeTitleThatIsNotSaved(page, "Second try");
    await page.reload();
    await expect(banner(page)).toBeVisible();
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).not.toHaveValue(NOTE);

    test.fail();
    await expect(titleOf(page)).toHaveValue("Second try");
  });

  test("a second tab leaves the first one's unsaved copy alone", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    const second = await page.context().newPage();
    await second.goto(`${baseURL ?? ""}notes?note=${id}`);
    await expect(titleOf(second)).toHaveValue(NOTE);

    await serverIsAway(page);
    await typeTitleThatIsNotSaved(page, "Only in the first tab");
    await page.close();
    await drawLine(second);
    await expect.poll(async () => (await savedNote(second, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(1);
    await expect(second.getByRole("button", { name: /^Saved/ })).toBeVisible();

    await second.reload();
    await expect(titleOf(second)).toHaveValue(NOTE);
    test.fail();
    await expect(banner(second)).toBeVisible();
  });

  test("going back from one note straight to another shows the other one", async ({ page, baseURL }) => {
    const first = await note(page, baseURL ?? "", NOTE);
    const second = await note(page, baseURL ?? "", OTHER);
    const asItWas = await savedNote(page, baseURL ?? "", second);
    await page.goto("notes");
    await page.getByRole("button", { name: `Open ${NOTE}` }).click();
    await expect(titleOf(page)).toHaveValue(NOTE);
    await page.getByRole("button", { name: "Back to notes" }).click();
    await page.getByRole("button", { name: `Open ${OTHER}` }).click();
    await expect(titleOf(page)).toHaveValue(OTHER);

    await page.evaluate(() => history.go(-2));
    await expect(page).toHaveURL(new RegExp(`note=${first}`));
    await page.waitForTimeout(1_000);

    await expect(titleOf(page)).toHaveValue(NOTE);
    await drawLine(page);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", first)).pages[0]?.strokes.length).toBe(1);
    expect(await savedNote(page, baseURL ?? "", second)).toEqual(asItWas);
  });
});
