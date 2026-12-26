import type { Locator, Page } from "@playwright/test";

import { it } from "./devices";
import { expect, test } from "./fixtures";

const MINIMAL_PDF =
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";

/** Keeps this run's books and notes apart from what an earlier run left. */
const TAG = Date.now().toString(36);

const WIDTHS = [360, 390, 412, 430, 1280];

async function linesOf(text: Locator): Promise<number> {
  return text.evaluate((el) =>
    Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
  );
}

function deletesOf(page: Page): string[] {
  const deletes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") deletes.push(new URL(request.url()).pathname.replace(/^.*-api/, ""));
  });
  return deletes;
}

function apiOf(baseURL: string): { api: string; headers: Record<string, string> } {
  const api = process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString();
  return { api, headers: { Origin: new URL(baseURL).origin } };
}

async function upload(page: Page, baseURL: string, name: string, mimeType: string, bytes: Buffer): Promise<string> {
  const { api, headers } = apiOf(baseURL);
  const made = await page
    .context()
    .request.post(`${api}/library`, { headers, multipart: { file: { name, mimeType, buffer: bytes } } });
  expect(made.ok(), `${name} uploads`).toBe(true);
  return ((await made.json()) as { id: string }).id;
}

async function fromMenu(page: Page, name: string, item: string): Promise<void> {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

test("removing a book asks first, and the focus stays among the covers", async ({ page, baseURL }) => {
  const older = await upload(
    page,
    baseURL ?? "",
    `Made Up Older ${TAG}.pdf`,
    "application/pdf",
    Buffer.from(MINIMAL_PDF),
  );
  await upload(page, baseURL ?? "", `Made Up Newer ${TAG}.pdf`, "application/pdf", Buffer.from(MINIMAL_PDF));
  const deletes = deletesOf(page);
  await page.goto("");
  const cover = page.getByRole("button", { name: `Open Made Up Newer ${TAG}` });
  const question = page.getByRole("dialog", { name: `Remove “Made Up Newer ${TAG}” from the library?` });

  await fromMenu(page, `Made Up Newer ${TAG}`, "Remove");
  await expect(question).toContainText("Its file is deleted for everyone.");
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(deletes).toEqual([]);
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(cover).toBeFocused();
  expect(deletes).toEqual([]);

  await fromMenu(page, `Made Up Newer ${TAG}`, "Remove");
  await question.getByRole("button", { name: "Remove" }).click();
  await expect(cover).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Open Made Up Older ${TAG}` })).toBeFocused();
  expect(deletes).toHaveLength(1);
  await page.context().request.delete(`${apiOf(baseURL ?? "").api}/library/${older}`, {
    headers: apiOf(baseURL ?? "").headers,
  });
});

test("deleting a note asks first, and the focus stays among the notes", async ({ page, baseURL }) => {
  const { api, headers } = apiOf(baseURL ?? "");
  for (const title of [`Made up one ${TAG}`, `Made up two ${TAG}`]) {
    const made = await page.context().request.post(`${api}/notes`, { headers, data: { title } });
    expect(made.ok()).toBe(true);
  }
  const deletes = deletesOf(page);
  await page.goto("notes");
  const rows = page.getByRole("button", { name: new RegExp(`^Open Made up .* ${TAG}$`) });
  await expect(rows).toHaveCount(2);
  const [first, second] = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  const title = (first ?? "").replace(/^Open /, "");
  const question = page.getByRole("dialog", { name: `Delete “${title}”?` });

  await fromMenu(page, title, "Delete");
  await expect(question).toContainText("This can’t be undone.");
  expect(deletes).toEqual([]);
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole("button", { name: first ?? "" })).toBeFocused();
  expect(deletes).toEqual([]);

  await fromMenu(page, title, "Delete");
  await question.getByRole("button", { name: "Delete" }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("button", { name: second ?? "" })).toBeFocused();
  expect(deletes).toHaveLength(1);
});

test("deleting a song in the Jukebox asks first", async ({ page, baseURL }) => {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  await upload(page, baseURL ?? "", `Made Up Song ${TAG}.mp3`, "audio/mpeg", Buffer.concat([frame, frame, frame]));
  const deletes = deletesOf(page);
  await page.goto("jukebox");
  const trash = page.getByRole("button", { name: `Delete Made Up Song ${TAG}` });

  await trash.click();
  await expect(page.getByText("Delete from Atrium for everyone?")).toBeVisible();
  expect(deletes).toEqual([]);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(trash).toBeVisible();
  expect(deletes).toEqual([]);

  await trash.click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(trash).toHaveCount(0);
  expect(deletes).toHaveLength(1);
});

test("the question beside a song leaves its title room", async ({ page, baseURL }) => {
  const title = `The Made Up Night Train to the Seaside That Nobody Remembered to Wake Up For ${TAG}`;
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const song = await upload(page, baseURL ?? "", `${title}.mp3`, "audio/mpeg", Buffer.concat([frame, frame, frame]));
  const words = page.getByRole("region", { name: "Playlist" }).getByText(title);
  await page.goto("jukebox");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    const lines = await linesOf(words);
    expect(lines, `the title is on the screen at ${width} px`).toBeGreaterThanOrEqual(1);
    await page.getByRole("button", { name: `Delete ${title}` }).click();
    await expect(page.getByText("Delete from Atrium for everyone?")).toBeVisible();
    expect(await linesOf(words), `the title's lines at ${width} px`).toBeLessThanOrEqual(lines);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  const { api, headers } = apiOf(baseURL ?? "");
  await page.context().request.delete(`${api}/library/${song}`, { headers });
});

it("deleting a version asks first, on the one line the version has", async ({ devices }) => {
  const { phone } = devices;
  const deletes = deletesOf(phone);
  const book = await devices.publish("First", "Second");
  // A date is as wide as its month and day, so both versions get one of the widest.
  await phone.route(/\/library\/[^/]+\/versions$/, async (route) => {
    const answer = await route.fetch();
    const said = (await answer.json()) as { versions: object[] };
    const versions = said.versions.map((version) => ({ ...version, publishedAt: "2026-11-30T10:00:00.000Z" }));
    await route.fulfill({ response: answer, json: { ...said, versions } });
  });
  await devices.openByAddress(book);
  for (const width of WIDTHS) {
    await phone.setViewportSize({ width, height: 844 });
    await phone.keyboard.press("Shift");
    await phone.getByRole("button", { name: "Choose a version" }).click();
    const trash = phone.getByRole("button", { name: "Delete version 2" });
    await trash.click();
    await expect(phone.getByRole("button", { name: "Delete?" })).toBeVisible();
    expect(await linesOf(phone.getByText("Version 2", { exact: true }).last()), `lines at ${width} px`).toBe(1);
    await phone.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(trash).toBeVisible();
    await phone.keyboard.press("Escape");
    await expect(trash).toHaveCount(0);
  }
  expect(deletes).toEqual([]);
});
