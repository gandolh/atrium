import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

const MINIMAL_PDF =
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";

/** Keeps this run's books and notes apart from what an earlier run left. */
const TAG = Date.now().toString(36);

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
  await page.getByRole("button", { name: "No", exact: true }).click();
  await expect(trash).toBeVisible();
  expect(deletes).toEqual([]);

  await trash.click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(trash).toHaveCount(0);
  expect(deletes).toHaveLength(1);
});
