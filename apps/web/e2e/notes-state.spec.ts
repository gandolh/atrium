import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

interface NoteRow {
  id: string;
  title: string;
}

interface SavedNote extends NoteRow {
  pages: { strokes: unknown[]; texts: { text: string }[] }[];
}

const FIRST = "Notes state first";
const SECOND = "Notes state second";
const RENAMED = "Notes state renamed";
const FOLDER = "Notes state folder";

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function origin(baseURL: string): Record<string, string> {
  return { Origin: new URL(baseURL).origin };
}

async function cleanUp(page: Page, baseURL: string): Promise<void> {
  const request = page.context().request;
  const notes = (await (await request.get(api(baseURL, "/notes"))).json()) as NoteRow[];
  for (const note of notes.filter((n) => [FIRST, SECOND, RENAMED].includes(n.title))) {
    await request.delete(api(baseURL, `/notes/${note.id}`), { headers: origin(baseURL) });
  }
  const folders = (await (await request.get(api(baseURL, "/note-folders"))).json()) as { id: string; name: string }[];
  for (const folder of folders.filter((f) => f.name === FOLDER)) {
    await request.delete(api(baseURL, `/note-folders/${folder.id}`), { headers: origin(baseURL) });
  }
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

function sheet(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..");
}

function inkPaths(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden]) path');
}

async function stroke(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("no sheet");
  const at = ([x, y]: [number, number]) => [box.x + x * box.width, box.y + y * box.width] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    const t = step / 12;
    await page.mouse.move(...at([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]));
  }
  await page.mouse.up();
}

async function openFromList(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: `Open ${title}` }).click();
  await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(title);
}

async function backToList(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Back to notes" }).click();
  await expect(page.getByRole("region", { name: "Notes" })).toBeVisible();
}

test.describe.configure({ timeout: 90_000 });

test.describe("a note's state", () => {
  test.beforeEach(async ({ page, baseURL }) => cleanUp(page, baseURL ?? ""));
  test.afterEach(async ({ page, baseURL }) => cleanUp(page, baseURL ?? ""));

  test("ink, a text box and a new title written just before leaving are there on coming back", async ({
    page,
    baseURL,
  }) => {
    const id = await createNote(page, baseURL ?? "", FIRST);
    await page.goto("notes");
    await openFromList(page, FIRST);
    await expect(inkPaths(page)).toHaveCount(0);

    await stroke(page, [0.2, 0.2], [0.7, 0.25]);
    await stroke(page, [0.2, 0.35], [0.6, 0.4]);
    await expect(inkPaths(page)).toHaveCount(2);
    await page.getByRole("radio", { name: "Text" }).click();
    const box = await sheet(page).boundingBox();
    if (!box) throw new Error("no sheet");
    await page.mouse.click(box.x + 0.3 * box.width, box.y + 0.6 * box.width);
    await page.getByPlaceholder("Type…").fill("Remember the lamp oil");
    await page.getByRole("textbox", { name: "Note title" }).fill(RENAMED);
    await backToList(page);

    await page.goto("");
    await page.goto("notes");
    await openFromList(page, RENAMED);
    await expect(inkPaths(page)).toHaveCount(2);
    await expect(page.locator("textarea").filter({ hasText: "Remember the lamp oil" })).toHaveCount(1);
    const saved = await savedNote(page, baseURL ?? "", id);
    expect(saved.title).toBe(RENAMED);
    expect(saved.pages[0]?.strokes).toHaveLength(2);
    expect(saved.pages[0]?.texts.map((t) => t.text)).toEqual(["Remember the lamp oil"]);
  });

  test("a second note opens without the first one's ink", async ({ page, baseURL }) => {
    const first = await createNote(page, baseURL ?? "", FIRST);
    const second = await createNote(page, baseURL ?? "", SECOND);
    await page.goto("notes");

    await openFromList(page, FIRST);
    await stroke(page, [0.2, 0.2], [0.7, 0.3]);
    await stroke(page, [0.2, 0.4], [0.7, 0.5]);
    await stroke(page, [0.2, 0.6], [0.7, 0.7]);
    await expect(inkPaths(page)).toHaveCount(3);
    await backToList(page);

    await openFromList(page, SECOND);
    await expect(inkPaths(page)).toHaveCount(0);
    await stroke(page, [0.3, 0.3], [0.6, 0.3]);
    await expect(inkPaths(page)).toHaveCount(1);
    await page.goBack();
    await expect(page.getByRole("region", { name: "Notes" })).toBeVisible();

    await expect.poll(async () => (await savedNote(page, baseURL ?? "", first)).pages[0]?.strokes.length).toBe(3);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", second)).pages[0]?.strokes.length).toBe(1);
  });

  test("a note opened again in the same visit shows the ink saved in it", async ({ page, baseURL }) => {
    const id = await createNote(page, baseURL ?? "", FIRST);
    await page.goto("notes");

    await openFromList(page, FIRST);
    await stroke(page, [0.2, 0.2], [0.7, 0.3]);
    await stroke(page, [0.2, 0.4], [0.7, 0.5]);
    await expect(inkPaths(page)).toHaveCount(2);
    await backToList(page);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(2);

    await openFromList(page, FIRST);
    await expect(inkPaths(page)).toHaveCount(2);
    await stroke(page, [0.2, 0.6], [0.7, 0.7]);
    await expect(inkPaths(page)).toHaveCount(3);
    await backToList(page);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(3);
  });

  test("ink the server refused comes back as a recovered copy, and restoring it saves it", async ({
    page,
    baseURL,
  }) => {
    const id = await createNote(page, baseURL ?? "", FIRST);
    const refuse = (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
      route.request().method() === "PATCH" ? route.abort() : route.fallback();
    await page.route(`**/notes/${id}`, refuse);
    await page.goto(`notes?note=${id}`);
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(FIRST);

    const refused = page.waitForEvent("requestfailed", (r) => r.method() === "PATCH" && r.url().endsWith(id));
    await stroke(page, [0.2, 0.2], [0.7, 0.3]);
    await stroke(page, [0.2, 0.4], [0.7, 0.5]);
    await refused;
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Note title" })).toHaveValue(FIRST);
    await expect(inkPaths(page)).toHaveCount(0);

    const banner = page.getByRole("region", { name: "Recovered unsaved changes" });
    await expect(banner).toBeVisible();
    await page.unroute(`**/notes/${id}`, refuse);
    await banner.getByRole("button", { name: "Restore them" }).click();
    await expect(banner).toHaveCount(0);
    await expect(inkPaths(page)).toHaveCount(2);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(2);

    await page.reload();
    await expect(inkPaths(page)).toHaveCount(2);
    await expect(page.getByRole("region", { name: "Recovered unsaved changes" })).toHaveCount(0);
  });

  test("a folded folder stays folded after a reload", async ({ page, baseURL }) => {
    const base = baseURL ?? "";
    const folder = await page.context().request.post(api(base, "/note-folders"), {
      headers: origin(base),
      data: { name: FOLDER, parentId: null },
    });
    expect(folder.ok(), "the folder is created").toBe(true);
    const { id: folderId } = (await folder.json()) as { id: string };
    const noteId = await createNote(page, base, FIRST);
    const moved = await page.context().request.patch(api(base, `/notes/${noteId}/folder`), {
      headers: origin(base),
      data: { folderId },
    });
    expect(moved.ok(), "the note moves into the folder").toBe(true);

    await page.goto("notes");
    const toggle = page.getByRole("button", { name: new RegExp(`^${FOLDER}`) });
    const note = page.getByRole("button", { name: `Open ${FIRST}` });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(note).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(note).toHaveCount(0);
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(note).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(note).toBeVisible();
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
