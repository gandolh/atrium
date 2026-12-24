import { readFileSync } from "node:fs";

import type { Page } from "@playwright/test";
import type { Player } from "@ebook-reader/shared";

import { apiJson, expect, test } from "./fixtures";

// Safari on an iPhone zooms the page when a field's text is smaller than this.
const NO_ZOOM = "16px";
const NAME = "Field size";
// What takes typing or opens a list. A note's text box is not here: its size follows the page.
const FIELDS =
  "select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color])";

const PLAYER: Player = {
  guildId: "100000000000000001",
  guildName: "Stub server",
  online: true,
  lastSeenAt: new Date().toISOString(),
  voiceChannel: null,
  voiceChannels: [{ id: "200000000000000001", name: "Lounge" }],
  state: "idle",
  playId: 0,
  track: null,
  positionMs: 0,
  positionAt: null,
  shuffle: false,
  repeat: "off",
  queue: [],
  upcoming: [{ id: "stub-track", title: "Song", artist: "Stubs", album: "Stubs", trackNumber: 1, durationSeconds: 60 }],
  failure: null,
};

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

async function cleanUp(page: Page, baseURL: string): Promise<void> {
  const headers = { Origin: new URL(baseURL).origin };
  const request = page.context().request;
  for (const [path, key] of [
    ["/library", "title"],
    ["/latex", "title"],
    ["/notes", "title"],
  ] as const) {
    for (const row of await apiJson<Record<string, string>[]>(page, baseURL, path)) {
      if (row[key] !== NAME && row[key] !== "progress-walk") continue;
      await request.delete(api(baseURL, `${path}/${row.id}`), { headers });
    }
  }
}

async function make(page: Page, baseURL: string, path: "/notes" | "/latex"): Promise<string> {
  const created = await page.context().request.post(api(baseURL, path), {
    headers: { Origin: new URL(baseURL).origin },
    data: { title: NAME },
  });
  expect(created.ok(), "the document is created").toBe(true);
  return ((await created.json()) as { id: string }).id;
}

async function everyFieldIsBigEnough(page: Page, where: string): Promise<void> {
  const fields = page.locator(FIELDS).filter({ visible: true });
  await expect(fields.first(), `${where} has a field`).toBeVisible();
  const sizes = await fields.evaluateAll((all) =>
    all.map(
      (field) =>
        `${field.getAttribute("aria-label") ?? field.getAttribute("type") ?? field.tagName}: ${getComputedStyle(field).fontSize}`,
    ),
  );
  expect(
    sizes.filter((size) => parseFloat(size.slice(size.lastIndexOf(": ") + 2)) < parseFloat(NO_ZOOM)),
    where,
  ).toEqual([]);
}

test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 120_000 });
test.afterEach(async ({ page, baseURL }) => cleanUp(page, baseURL ?? ""));

test("no field on a phone is small enough to zoom the page", async ({ page, baseURL }) => {
  const base = baseURL ?? "";
  await cleanUp(page, base);
  await page.route("**/jukebox/players**", (route) => route.fulfill({ json: [PLAYER] }));
  const uploaded = await page.context().request.post(api(base, "/library"), {
    headers: { Origin: new URL(base).origin },
    multipart: {
      file: {
        name: "progress-walk.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(new URL("progress-walk.pdf", import.meta.url)),
      },
    },
  });
  expect(uploaded.ok(), "the book uploads").toBe(true);

  await page.goto("");
  await everyFieldIsBigEnough(page, "the library");
  await page.getByRole("button", { name: "More actions for progress-walk" }).first().click();
  await page.getByRole("menuitem", { name: /Look up/ }).click();
  await everyFieldIsBigEnough(page, "the look-up dialog");

  await page.goto("discover");
  await everyFieldIsBigEnough(page, "Discover");
  await page.goto("settings");
  await everyFieldIsBigEnough(page, "the settings");
  await page.goto("profiles");
  await page.getByRole("button", { name: "+ Add profile" }).click();
  await everyFieldIsBigEnough(page, "the profiles");
  await page.goto("jukebox");
  await expect(page.getByRole("region", { name: "Playlist" })).toBeVisible();
  await everyFieldIsBigEnough(page, "the Jukebox");

  await page.goto("notes");
  await page.getByRole("button", { name: "New folder" }).click();
  await everyFieldIsBigEnough(page, "a new folder");
  await page.goto(`notes?note=${await make(page, base, "/notes")}`);
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("button", { name: "Custom colour" }).click();
  await expect(page.getByRole("textbox", { name: "Hex colour" })).toBeVisible();
  await everyFieldIsBigEnough(page, "the note editor");

  await page.goto(`latex?project=${await make(page, base, "/latex")}`);
  await page.getByRole("button", { name: "Files" }).click();
  await page.getByRole("button", { name: "+ New file" }).click();
  await everyFieldIsBigEnough(page, "a new file");
  await page.getByRole("button", { name: "Source" }).click();
  await expect(page.getByRole("textbox", { name: "main.tex source" })).toHaveCSS("font-size", NO_ZOOM);

  await page.goto("");
  await page.getByRole("button", { name: "Open progress-walk" }).first().click();
  await expect(page.getByRole("textbox", { name: /Go to page/ })).toBeVisible({ timeout: 20_000 });
  await everyFieldIsBigEnough(page, "the reader");
  // The bar hides itself on a phone, so the button is pressed by key.
  await page.getByRole("button", { name: "Search in book" }).press("Enter");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await everyFieldIsBigEnough(page, "the reader's search");
});
