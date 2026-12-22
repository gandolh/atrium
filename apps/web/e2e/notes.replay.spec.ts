import type { Browser, Locator, Page } from "@playwright/test";

import { expect as expectSoon, signIn, test } from "./fixtures";

// On a busy machine a page can take longer than the default five seconds to open.
const expect = expectSoon.configure({ timeout: 30_000 });

// The paths came out of the model in .claude/skills/verify-notes, except going back from one note to another, which
// came from reading, and the tests that look into the browser's copies.

declare global {
  interface Window {
    serverIsBack: typeof window.fetch;
  }
}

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

function question(page: Page): Locator {
  return page.getByRole("region", { name: "Changed somewhere else" });
}

function textBox(page: Page, text: string): Locator {
  return page.locator("textarea").filter({ hasText: text });
}

async function drawLine(page: Page): Promise<void> {
  const box = await page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..").boundingBox();
  if (!box) throw new Error("no sheet");
  await page.mouse.move(box.x + 0.2 * box.width, box.y + 0.2 * box.width);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.7 * box.width, box.y + 0.3 * box.width, { steps: 12 });
  await page.mouse.up();
}

// Not `page.route`: the save that a page sends while it closes slips past it and reaches the server.
function refuseToSave(): void {
  const send = window.fetch;
  window.serverIsBack = send;
  window.fetch = (input, init) =>
    init?.method === "PATCH" && String(input).includes("/notes/")
      ? Promise.reject(new TypeError("Failed to fetch"))
      : send(input, init);
}

async function serverIsAway(page: Page): Promise<void> {
  await page.addInitScript(refuseToSave);
  await page.evaluate(refuseToSave);
}

async function typeTitleThatIsNotSaved(page: Page, title: string): Promise<void> {
  await titleOf(page).fill(title);
  await page.getByText("Not saved, retrying").waitFor();
}

interface KeptCopy {
  key: string[];
  title: string;
  at: number;
}

async function keptCopies(page: Page, id: string): Promise<KeptCopy[]> {
  return page.evaluate(
    (noteId) =>
      new Promise<KeptCopy[]>((resolve, reject) => {
        const open = indexedDB.open("atrium-unsaved", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("notes");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const found: KeptCopy[] = [];
          const tx = open.result.transaction("notes");
          const cursor = tx.objectStore("notes").openCursor();
          cursor.onsuccess = () => {
            if (!cursor.result) return;
            const key = cursor.result.key as string[];
            const { title, at } = cursor.result.value as KeptCopy;
            if (key[2] === noteId) found.push({ key, title, at });
            cursor.result.continue();
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve(found);
          };
        };
      }),
    id,
  );
}

// Until 2026-12-22 the page kept one copy per note, under these three parts. A fourth one names the editor since then.
async function keyWithoutEditor(page: Page, baseURL: string, id: string): Promise<string[]> {
  const session = (await (await page.context().request.get(api(baseURL, "/auth/session"))).json()) as {
    user: { id: string };
  };
  const profile = await page.evaluate(() => localStorage.getItem("ebook-reader.profile"));
  return [session.user.id, profile ?? "", id];
}

async function putCopy(page: Page, copy: KeptCopy): Promise<void> {
  await page.evaluate(
    ({ key, title, at }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("atrium-unsaved", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("notes");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("notes", "readwrite");
          tx.objectStore("notes").put({ title, pages: [{ template: "blank", strokes: [], texts: [] }], at }, key);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    copy,
  );
}

async function saveElsewhere(page: Page, baseURL: string, id: string, title: string, box?: string): Promise<void> {
  const texts = box === undefined ? [] : [{ id: "t1", x: 0.1, y: 0.6, w: 0.5, size: 0.03, text: box }];
  const saved = await page.context().request.patch(api(baseURL, `/notes/${id}`), {
    headers: origin(baseURL),
    data: { title, pages: [{ strokes: [], texts }] },
  });
  expect(saved.ok(), "the other device saves").toBe(true);
}

async function otherDevice(browser: Browser, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
  const page = await context.newPage();
  await signIn(page, baseURL);
  return page;
}

async function windowGetsTheFocus(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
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

    await saveElsewhere(page, baseURL ?? "", id, NOTE, "Lamp oil");
    await page.getByRole("button", { name: `Open ${NOTE}` }).click();
    await expect(textBox(page, "Lamp oil")).toHaveCount(1);
    await drawLine(page);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(1);
    expect((await savedNote(page, baseURL ?? "", id)).pages[0]?.texts.map((t) => t.text)).toEqual(["Lamp oil"]);
    await expect(question(page)).toHaveCount(0);
  });

  test("what one browser wrote is in the other one when that window gets the focus, and Undo leaves it there", async ({
    page,
    browser,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    const other = await otherDevice(browser, baseURL ?? "");
    await other.goto(`notes?note=${id}`);
    await expect(titleOf(other)).toHaveValue(NOTE);
    await drawLine(other);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).pages[0]?.strokes.length).toBe(1);

    await page.goto(`notes?note=${id}`);
    await titleOf(page).fill("Typed in the first");
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Typed in the first");

    await expect(page.getByRole("button", { name: /^Saved/ })).toBeVisible();
    const asSaved = await savedNote(page, baseURL ?? "", id);
    await expect(other.getByRole("button", { name: "Undo" })).toBeEnabled();
    await windowGetsTheFocus(other);
    await expect(titleOf(other)).toHaveValue("Typed in the first");
    await other.waitForTimeout(1_500);
    expect(await savedNote(page, baseURL ?? "", id), "showing it saves nothing").toEqual(asSaved);
    await expect(other.getByRole("button", { name: "Undo" })).toBeDisabled();
    await expect(question(other)).toHaveCount(0);
    await other.context().close();
  });

  test("Load that text shows the other device's text and keeps yours, whatever is typed next", async ({
    page,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    await saveElsewhere(page, baseURL ?? "", id, "Written on the phone", "Lamp oil");
    await titleOf(page).fill("Written on the laptop");
    await question(page).waitFor();
    await expect(page.getByRole("status").filter({ hasText: /^Not saved$/ })).toHaveCount(1);
    expect((await savedNote(page, baseURL ?? "", id)).title).toBe("Written on the phone");

    await titleOf(page).fill("Written on the laptop, and more");
    await question(page).getByRole("button", { name: "Load that text" }).click();
    await expect(titleOf(page)).toHaveValue("Written on the phone");
    await expect(textBox(page, "Lamp oil")).toHaveCount(1);
    await expect(question(page)).toHaveCount(0);

    await titleOf(page).fill("Written on the phone, seen here");
    await expect
      .poll(async () => (await savedNote(page, baseURL ?? "", id)).title)
      .toBe("Written on the phone, seen here");
    await page.reload();
    await banner(page).waitFor();
    await expect(titleOf(page)).toHaveValue("Written on the phone, seen here");
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).toHaveValue("Written on the laptop, and more");
    await expect
      .poll(async () => (await savedNote(page, baseURL ?? "", id)).title)
      .toBe("Written on the laptop, and more");
    await expect.poll(async () => keptCopies(page, id)).toEqual([]);
  });

  test("Keep mine saves your text over the other one, and asks again when that one has changed too", async ({
    page,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    await saveElsewhere(page, baseURL ?? "", id, "Written on the phone");
    const readAgain = page.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith(id));
    await titleOf(page).fill("Written on the laptop");
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await readAgain;
    await expect(titleOf(page)).toHaveValue("Written on the laptop");
    await question(page).waitFor();
    await saveElsewhere(page, baseURL ?? "", id, "Written on the phone later");

    await question(page).getByRole("button", { name: "Keep mine" }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Not saved$/ })).toHaveCount(1);
    await question(page).waitFor();
    expect((await savedNote(page, baseURL ?? "", id)).title).toBe("Written on the phone later");

    await page.waitForTimeout(600);
    await question(page).getByRole("button", { name: "Keep mine" }).click();
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Written on the laptop");
    await expect(page.getByRole("button", { name: /^Saved/ })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await expect.poll(async () => keptCopies(page, id)).toEqual([]);
  });

  test("a save whose answer is lost is followed by a good one, with no question", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    let saves = 0;
    const refused: string[] = [];
    await page.route("**/notes/*", async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      saves += 1;
      if (saves > 2) return route.fallback();
      if (saves === 1) await route.fetch();
      return route.abort();
    });
    page.on("response", (response) => {
      if (response.status() === 412) refused.push(response.url());
    });

    await titleOf(page).fill("Stored, and nobody heard");
    await page.getByText("Not saved, retrying").waitFor();
    expect((await savedNote(page, baseURL ?? "", id)).title).toBe("Stored, and nobody heard");
    await titleOf(page).fill("Never arrived");
    await expect.poll(() => saves).toBe(2);
    await titleOf(page).fill("Arrived");
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Arrived");
    await expect(page.getByRole("button", { name: /^Saved/ })).toBeVisible();
    expect(refused, "the server refused the save made from the version before").toHaveLength(1);
    await expect(question(page)).toHaveCount(0);
  });

  test("ten seconds of steady writing never asks", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    const answers: number[] = [];
    page.on("response", (response) => {
      if (response.request().method() === "PATCH" && response.url().endsWith(id)) answers.push(response.status());
    });
    const text = "Milk, bread and lamp oil, and then a walk to the river before it rains again.";
    await titleOf(page).fill("");
    await titleOf(page).pressSequentially(text, { delay: 130 });
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe(text);
    expect(answers.length, "it saved while the writing went on").toBeGreaterThan(1);
    expect(answers.filter((status) => status !== 200)).toEqual([]);
    await expect(question(page)).toHaveCount(0);
  });

  test("a page that closes over a newer text leaves its own as a recovered copy", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    expect(await keptCopies(page, id), "nothing is kept yet, and the browser's store is open").toEqual([]);
    await saveElsewhere(page, baseURL ?? "", id, "Written on the phone");
    await titleOf(page).fill("Written on the laptop");
    await page.reload();
    await expect(titleOf(page)).toHaveValue("Written on the phone");
    await banner(page).waitFor();
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).toHaveValue("Written on the laptop");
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
    await banner(page).waitFor();

    await typeTitleThatIsNotSaved(page, "Second try");
    await page.reload();
    await banner(page).waitFor();
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).not.toHaveValue(NOTE);

    await expect(titleOf(page)).toHaveValue("Second try");
  });

  test("what was typed right before the page closes is kept in the browser", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await serverIsAway(page);
    await page.goto(`notes?note=${id}`);
    await expect(titleOf(page)).toHaveValue(NOTE);
    expect(await keptCopies(page, id), "nothing is kept yet, and the browser's store is open").toEqual([]);
    await titleOf(page).fill("Last words");
    await page.reload();
    await banner(page).waitFor();
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).toHaveValue("Last words");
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
    await banner(second).waitFor();
    await banner(second).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(second)).toHaveValue("Only in the first tab");
  });

  test("two copies are offered, the newest first, and one kept before each editor had its own is found too", async ({
    page,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await page.goto("notes");
    const key = await keyWithoutEditor(page, baseURL ?? "", id);
    await putCopy(page, { key, title: "Kept the old way", at: Date.now() - 60_000 });
    await putCopy(page, { key: [...key, "closed editor"], title: "Kept by an editor", at: Date.now() - 30_000 });

    await page.goto(`notes?note=${id}`);
    await banner(page).waitFor();
    await banner(page).getByRole("button", { name: "Discard" }).dblclick();
    await expect.poll(async () => (await keptCopies(page, id)).map((c) => c.title)).toEqual(["Kept the old way"]);
    await expect(banner(page)).toBeVisible();
    await expect(titleOf(page)).toHaveValue(NOTE);

    await page.waitForTimeout(600);
    await banner(page).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(page)).toHaveValue("Kept the old way");
    await expect(banner(page)).toHaveCount(0);
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Kept the old way");
    await expect.poll(async () => keptCopies(page, id)).toEqual([]);
  });

  test("a restored copy stays in the browser until the editor has kept its own", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await serverIsAway(page);
    await page.goto("notes");
    const key = await keyWithoutEditor(page, baseURL ?? "", id);
    await putCopy(page, { key, title: "Kept the old way", at: Date.now() - 60_000 });
    await page.goto(`notes?note=${id}`);
    await banner(page).waitFor();
    await banner(page).getByRole("button", { name: "Restore them" }).click();

    let copies = await keptCopies(page, id);
    while (copies.some((c) => c.key.length === 3)) {
      expect(copies.map((c) => c.title)).toContain("Kept the old way");
      copies = await keptCopies(page, id);
    }
    expect(copies.map((c) => [c.title, c.key.length])).toEqual([["Kept the old way", 4]]);
  });

  test("Discard leaves a copy that has changed since it was offered", async ({ page, baseURL }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await serverIsAway(page);
    await page.goto(`notes?note=${id}`);
    await typeTitleThatIsNotSaved(page, "First words");
    const second = await page.context().newPage();
    await second.goto(`${baseURL ?? ""}notes?note=${id}`);
    await banner(second).waitFor();

    await titleOf(page).fill("First words and more");
    await expect.poll(async () => (await keptCopies(page, id)).map((c) => c.title)).toEqual(["First words and more"]);
    await banner(second).getByRole("button", { name: "Discard" }).click();
    await expect(banner(second)).toHaveCount(0);

    await second.reload();
    await banner(second).waitFor();
    await banner(second).getByRole("button", { name: "Restore them" }).click();
    await expect(titleOf(second)).toHaveValue("First words and more");
  });

  test("a copy goes when a later try saves the note, so it isn't offered over a newer text", async ({
    page,
    baseURL,
  }) => {
    const id = await note(page, baseURL ?? "", NOTE);
    await serverIsAway(page);
    await page.goto(`notes?note=${id}`);
    await typeTitleThatIsNotSaved(page, "Saved at the second try");
    expect(await keptCopies(page, id)).toHaveLength(1);
    await page.evaluate(() => {
      window.fetch = window.serverIsBack;
    });
    await expect.poll(async () => (await savedNote(page, baseURL ?? "", id)).title).toBe("Saved at the second try");
    await expect.poll(async () => keptCopies(page, id)).toEqual([]);

    await saveElsewhere(page, baseURL ?? "", id, "Written on the phone");
    await page.reload();
    await expect(titleOf(page)).toHaveValue("Written on the phone");
    await page.waitForTimeout(1_000);
    await expect(banner(page)).toHaveCount(0);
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
