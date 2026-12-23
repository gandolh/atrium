import type { Locator, Page, Route } from "@playwright/test";

import { expect, signIn, test } from "./fixtures";

const MAIN = [
  "\\documentclass{article}",
  "\\begin{document}",
  "",
  "The first paragraph.",
  "",
  "The second paragraph.",
  "",
  "The end.",
  "\\end{document}",
  "",
].join("\n");

const BROKEN_LINE = 6;
const BROKEN = MAIN.replace("The second paragraph.", "The second \\nosuchmacro paragraph.");

const CHAPTER = "Chapter notes, not compiled on their own.\n";

interface Project {
  id: string;
  title: string;
}

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

function origin(baseURL: string): Record<string, string> {
  return { Origin: new URL(baseURL).origin };
}

async function makeProject(page: Page, baseURL: string, main: string): Promise<Project> {
  const request = page.context().request;
  const created = await request.post(api(baseURL, "/latex"), {
    headers: origin(baseURL),
    data: { title: "Editor walk" },
  });
  expect(created.ok(), "the project is created").toBe(true);
  const project = (await created.json()) as Project;
  await write(page, baseURL, project.id, "main.tex", main);
  await write(page, baseURL, project.id, "chapter.tex", CHAPTER);
  return project;
}

async function write(page: Page, baseURL: string, id: string, path: string, text: string): Promise<void> {
  const written = await page.context().request.put(api(baseURL, `/latex/${id}/files/${path}`), {
    headers: { ...origin(baseURL), "Content-Type": "text/plain; charset=utf-8" },
    data: text,
  });
  expect(written.ok(), `${path} is written`).toBe(true);
}

async function removeProject(page: Page, baseURL: string, id: string): Promise<void> {
  await page.context().request.delete(api(baseURL, `/latex/${id}`), { headers: origin(baseURL) });
}

async function storedText(page: Page, baseURL: string, id: string, path: string): Promise<string> {
  const response = await page.context().request.get(api(baseURL, `/latex/${id}/files/${path}`));
  expect(response.ok(), `GET ${path}`).toBe(true);
  return response.text();
}

function source(page: Page, path: string): Locator {
  return page.getByRole("textbox", { name: `${path} source` });
}

function fileRow(page: Page, path: string): Locator {
  return page
    .getByRole("complementary", { name: "Project files" })
    .getByRole("button", { name: new RegExp(`^${path.replace(".", "\\.")}`) });
}

async function open(page: Page, project: Project): Promise<void> {
  await page.goto(`latex?project=${project.id}`);
  await expect(source(page, "main.tex")).toBeVisible({ timeout: 20_000 });
}

async function typeAtEnd(page: Page, path: string, text: string): Promise<void> {
  await source(page, path).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

test.describe("the LaTeX editor", () => {
  let project: Project | null = null;

  test.afterEach(async ({ page, baseURL }) => {
    if (project) await removeProject(page, baseURL ?? "", project.id);
    project = null;
  });

  test("typing is saved on its own after a pause", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);
    await expect(page.getByText(/^Saved/)).toBeVisible();

    await typeAtEnd(page, "main.tex", "% typed and left");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 10_000 });
    expect(await storedText(page, baseURL ?? "", project.id, "main.tex")).toContain("% typed and left");
  });

  test("Ctrl+S saves at once", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);

    await typeAtEnd(page, "main.tex", "% saved by hand");
    const saved = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/files/main.tex"));
    await page.keyboard.press("Control+s");
    expect((await saved).postData()).toContain("% saved by hand");
    await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 10_000 });
  });

  test("switching files keeps what was typed in each", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);

    await typeAtEnd(page, "main.tex", "% in main");
    await fileRow(page, "chapter.tex").click();
    await expect(source(page, "chapter.tex")).toContainText("Chapter notes");
    await expect(source(page, "chapter.tex")).not.toContainText("% in main");

    await typeAtEnd(page, "chapter.tex", "% in chapter");
    await fileRow(page, "main.tex").click();
    await expect(source(page, "main.tex")).toContainText("% in main");
    await expect(source(page, "main.tex")).not.toContainText("% in chapter");

    await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => storedText(page, baseURL ?? "", project?.id ?? "", "main.tex")).toContain("% in main");
    await expect
      .poll(() => storedText(page, baseURL ?? "", project?.id ?? "", "chapter.tex"))
      .toContain("% in chapter");
  });

  test("compiling shows the PDF in the preview", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);

    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByRole("region", { name: "Compiled PDF" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Recompile", exact: true })).toBeVisible();
  });

  test("with auto compile on, a pause in typing saves and then compiles", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);
    await page.getByRole("button", { name: "Compile options" }).click();
    await page.getByRole("menuitemradio", { name: "On" }).click();
    await page.keyboard.press("Escape");

    const order: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "PUT" && r.url().endsWith("/files/main.tex")) order.push("save");
      if (r.method() === "POST" && r.url().endsWith("/compile")) order.push("compile");
    });
    await typeAtEnd(page, "main.tex", "% auto");
    await expect(page.getByRole("region", { name: "Compiled PDF" })).toBeVisible({ timeout: 30_000 });
    expect(order.indexOf("save")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("save")).toBeLessThan(order.indexOf("compile"));
  });

  test("a diagnostic opens its file at its line", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", BROKEN);
    await open(page, project);
    await fileRow(page, "chapter.tex").click();
    await expect(source(page, "chapter.tex")).toBeVisible();

    await page.getByRole("button", { name: "Compile", exact: true }).click();
    const list = page.getByRole("dialog", { name: "Errors and warnings" });
    await expect(list).toBeVisible({ timeout: 30_000 });
    await list.getByRole("button", { name: new RegExp(`main\\.tex:${BROKEN_LINE}`) }).click();

    await expect(source(page, "main.tex")).toBeVisible();
    await expect(source(page, "main.tex").locator(".cm-atrium-reveal")).toContainText("\\nosuchmacro");
    await expect(source(page, "main.tex")).toBeFocused();
  });

  test("leaving with an unsaved change saves it", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);

    await typeAtEnd(page, "main.tex", "% typed then left");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await page.getByRole("link", { name: "← LaTeX" }).click();
    await expect(page.getByRole("link", { name: "← LaTeX" })).toBeHidden();

    await expect
      .poll(() => storedText(page, baseURL ?? "", project?.id ?? "", "main.tex"))
      .toContain("% typed then left");
    await open(page, project);
    await expect(source(page, "main.tex")).toContainText("% typed then left");
  });

  test("deleting the open file opens the main file", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);
    await fileRow(page, "chapter.tex").click();
    await expect(source(page, "chapter.tex")).toBeVisible();

    await page.getByRole("button", { name: "More actions for chapter.tex" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog", { name: "Delete “chapter.tex”?" }).getByRole("button", { name: "Delete" }).click();

    await expect(fileRow(page, "chapter.tex")).toBeHidden();
    await expect(source(page, "main.tex")).toContainText("The first paragraph.");
  });

  test("a title renamed elsewhere is not written back over", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);
    const title = page.getByRole("textbox", { name: "Project title" });
    await expect(title).toHaveValue("Editor walk");

    const renamed = await page.context().request.patch(api(baseURL ?? "", `/latex/${project.id}`), {
      headers: origin(baseURL ?? ""),
      data: { title: "Renamed in another tab" },
    });
    expect(renamed.ok()).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByRole("region", { name: "Compiled PDF" })).toBeVisible({ timeout: 30_000 });

    await expect(title).toHaveValue("Renamed in another tab");
    await page.waitForTimeout(1500);
    const stored = await page.context().request.get(api(baseURL ?? "", `/latex/${project.id}`));
    expect(((await stored.json()) as Project).title).toBe("Renamed in another tab");
  });

  test("a title edit is saved", async ({ page, baseURL }) => {
    project = await makeProject(page, baseURL ?? "", MAIN);
    await open(page, project);

    const title = page.getByRole("textbox", { name: "Project title" });
    await expect(title).toHaveValue("Editor walk");
    await title.fill("Editor walk, renamed");
    await expect
      .poll(async () => {
        const response = await page.context().request.get(api(baseURL ?? "", `/latex/${project?.id ?? ""}`));
        return ((await response.json()) as Project).title;
      })
      .toBe("Editor walk, renamed");
  });
});

const FROM_THE_PHONE = MAIN.replace("The end.", "The end, from the phone.");
const FILE_REQUEST = /\/files\/[^/]+$/;

function question(page: Page): Locator {
  return page.getByRole("region", { name: "Changed somewhere else" });
}

function recovered(page: Page): Locator {
  return page.getByRole("region", { name: "Recovered unsaved changes" });
}

function replaced(page: Page): Locator {
  return page.getByRole("region", { name: "Replaced text" });
}

async function focus(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

// A second click within half a second counts as a double click.
async function answer(banner: Locator, name: string): Promise<void> {
  await banner.page().waitForTimeout(600);
  await banner.getByRole("button", { name }).click();
}

test.describe("a LaTeX file that was changed somewhere else", () => {
  let project: Project;
  let base: string;

  test.beforeEach(async ({ page, baseURL }) => {
    base = baseURL ?? "";
    project = await makeProject(page, base, MAIN);
    await open(page, project);
    await expect(page.getByText(/^Saved/)).toBeVisible();
  });
  test.afterEach(({ page }) => removeProject(page, base, project.id));

  const stored = (page: Page, path = "main.tex") => storedText(page, base, project.id, path);
  const phoneWrites = (page: Page, text = FROM_THE_PHONE, path = "main.tex") =>
    write(page, base, project.id, path, text);

  test("shows its new text when the window gets the focus, and Undo keeps it", async ({ page, browser }) => {
    const phone = await (await browser.newContext({ baseURL: base })).newPage();
    await signIn(phone, base);
    await open(phone, project);
    await typeAtEnd(phone, "main.tex", "% from the phone");
    await expect.poll(() => stored(page)).toContain("% from the phone");

    await expect(source(page, "main.tex")).not.toContainText("% from the phone");
    await focus(page);
    await expect(source(page, "main.tex")).toContainText("% from the phone");
    await expect(question(page)).toHaveCount(0);

    await source(page, "main.tex").click();
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(1500);
    await expect(source(page, "main.tex")).toContainText("% from the phone");
    expect(await stored(page)).toContain("% from the phone");

    await typeAtEnd(page, "main.tex", " % and the laptop");
    await expect.poll(() => stored(page)).toContain("% from the phone % and the laptop");
    await focus(phone);
    await expect(source(phone, "main.tex")).toContainText("% and the laptop");
    await phone.context().close();
  });

  test("isn't replaced, and the loaded text keeps what was typed until it is restored", async ({ page }) => {
    await phoneWrites(page);
    await typeAtEnd(page, "main.tex", "% from the laptop");
    await expect(question(page)).toContainText("main.tex was changed somewhere else.");
    await expect(page.getByText("Not saved")).toBeVisible();
    let sent = 0;
    page.on("request", (r) => {
      if (r.method() === "PUT") sent += 1;
    });
    await page.keyboard.type(", more of it");
    await page.waitForTimeout(1500);
    expect(sent, "nothing is sent while the question is open").toBe(0);
    expect(await stored(page)).toBe(FROM_THE_PHONE);

    await answer(question(page), "Load that text");
    await expect(source(page, "main.tex")).toContainText("The end, from the phone.");
    await expect(source(page, "main.tex")).not.toContainText("% from the laptop");
    await expect(recovered(page)).toBeVisible();
    await page.getByRole("button", { name: "Compile", exact: true }).click();
    await expect(page.getByRole("region", { name: "Compiled PDF" })).toBeVisible({ timeout: 30_000 });
    await typeAtEnd(page, "main.tex", "% typed after loading");
    await expect.poll(() => stored(page)).toBe(`${FROM_THE_PHONE}% typed after loading`);
    await expect(page.getByText(/^Saved/)).toBeVisible();

    await page.reload();
    await expect(source(page, "main.tex")).toContainText("% typed after loading");
    await answer(recovered(page), "Restore them");
    await expect(source(page, "main.tex")).toContainText("% from the laptop, more of it");
    await expect.poll(() => stored(page)).toBe(`${MAIN}% from the laptop, more of it`);
    await expect(recovered(page)).toHaveCount(0);
  });

  test("leaves the refused text of one tab alone when another tab saves", async ({ page }) => {
    await phoneWrites(page);
    await typeAtEnd(page, "main.tex", "% refused in the first tab");
    await expect(question(page)).toBeVisible();
    const second = await page.context().newPage();
    await open(second, project);
    await answer(recovered(second), "Discard");
    await page.bringToFront();
    await source(page, "main.tex").click();
    await page.keyboard.type("!");
    await typeAtEnd(second, "main.tex", "% saved in the second");
    await expect.poll(() => stored(page)).toBe(`${FROM_THE_PHONE}% saved in the second`);
    await page.close();
    await second.reload();
    await expect(recovered(second)).toBeVisible();
    await answer(recovered(second), "Restore them");
    await expect(source(second, "main.tex")).toContainText("% refused in the first tab");
  });

  test("is replaced by Keep mine, and stays in the browser until it is discarded", async ({ page }) => {
    await phoneWrites(page);
    await typeAtEnd(page, "main.tex", "% from the laptop");
    await answer(question(page), "Keep mine");
    await expect.poll(() => stored(page)).toBe(`${MAIN}% from the laptop`);
    await expect(question(page)).toHaveCount(0);
    await expect(page.getByText(/^Saved/)).toBeVisible();

    await page.reload();
    await expect(replaced(page)).toContainText("The text you replaced in main.tex");
    await answer(replaced(page), "Restore it");
    await expect.poll(() => stored(page)).toBe(FROM_THE_PHONE);
    await page.reload();
    await expect(source(page, "main.tex")).toContainText("The end, from the phone.");
    await expect(replaced(page)).toHaveCount(0);
  });

  test("asks again when it changed once more before Keep mine", async ({ page }) => {
    await phoneWrites(page);
    await typeAtEnd(page, "main.tex", "% from the laptop");
    await expect(question(page)).toBeVisible();
    await phoneWrites(page, `${FROM_THE_PHONE}% twice`);
    await answer(question(page), "Keep mine");
    await page.waitForTimeout(1500);
    expect(await stored(page)).toBe(`${FROM_THE_PHONE}% twice`);
    await answer(question(page), "Load that text");
    await expect(source(page, "main.tex")).toContainText("% twice");
    await expect(recovered(page)).toBeVisible();
  });

  test("is not suspected during ten seconds of typing", async ({ page }) => {
    const answers: number[] = [];
    page.on("response", (r) => {
      if (r.request().method() === "PUT") answers.push(r.status());
    });
    await source(page, "main.tex").click();
    await page.keyboard.press("Control+End");
    for (let i = 0; i < 40; i++) {
      await page.keyboard.type(`word${i} `, { delay: 20 });
      await page.waitForTimeout(i % 5 === 4 ? 950 : 60);
      expect(await question(page).count()).toBe(0);
    }
    await expect(page.getByText(/^Saved/)).toBeVisible();
    expect(await stored(page)).toContain("word0 word1 ");
    expect(await stored(page)).toContain("word39 ");
    expect(new Set(answers)).toEqual(new Set([200]));
    expect(answers.length).toBeGreaterThan(3);

    await page.keyboard.press("Control+z");
    await expect(source(page, "main.tex"), "Undo goes back past a save").not.toContainText("word39");
  });

  test("is not suspected when the answer to its own save got lost", async ({ page }) => {
    const losesTheAnswer = async (route: Route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      await route.fetch();
      await route.abort();
    };
    await page.route(FILE_REQUEST, losesTheAnswer);
    await typeAtEnd(page, "main.tex", "% one");
    await expect(page.getByText("Not saved")).toBeVisible();
    await page.keyboard.type(", two");
    await expect.poll(() => stored(page)).toContain("% one");
    await page.waitForTimeout(1500);
    await page.unroute(FILE_REQUEST, losesTheAnswer);

    await page.keyboard.type(", three");
    await expect(page.getByText(/^Saved/)).toBeVisible();
    expect(await stored(page)).toBe(`${MAIN}% one, two, three`);
    await expect(question(page)).toHaveCount(0);
  });

  test("doesn't come back from a read that began before a save", async ({ page }) => {
    let answer: (() => Promise<void>) | undefined;
    await page.route(FILE_REQUEST, async (route) => {
      if (route.request().method() !== "GET" || answer) return route.fallback();
      const response = await route.fetch();
      answer = () => route.fulfill({ response }).catch(() => undefined);
    });
    await focus(page);
    await expect.poll(() => answer !== undefined).toBe(true);
    await typeAtEnd(page, "main.tex", "% typed meanwhile");
    await expect.poll(() => stored(page)).toContain("% typed meanwhile");
    await expect(page.getByText(/^Saved/)).toBeVisible();
    await answer?.();
    await page.waitForTimeout(500);
    await expect(source(page, "main.tex")).toContainText("% typed meanwhile");
  });

  test("says so when another file is on the screen by then", async ({ page }) => {
    await page.route(FILE_REQUEST, async (route) => {
      if (route.request().method() === "PUT") await phoneWrites(page);
      await route.fallback();
    });
    await typeAtEnd(page, "main.tex", "% typed and left");
    await fileRow(page, "chapter.tex").click();
    await expect(page.getByRole("alert")).toContainText("main.tex was changed somewhere else");
    await expect(question(page)).toHaveCount(0);
    expect(await stored(page)).toBe(FROM_THE_PHONE);
    expect(await stored(page, "chapter.tex")).toBe(CHAPTER);
    await page.unroute(FILE_REQUEST);

    await fileRow(page, "main.tex").click();
    await expect(source(page, "main.tex")).toContainText("The end, from the phone.");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await answer(recovered(page), "Restore them");
    await expect.poll(() => stored(page)).toBe(`${MAIN}% typed and left`);
  });

  test("keeps what was set aside when the file gets another name", async ({ page }) => {
    await phoneWrites(page);
    await typeAtEnd(page, "main.tex", "% from the laptop");
    await answer(question(page), "Load that text");
    await expect(recovered(page)).toBeVisible();
    await page.getByRole("button", { name: "More actions for main.tex" }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByRole("textbox", { name: "Rename main.tex" }).fill("paper.tex");
    await page.keyboard.press("Enter");
    await expect(source(page, "paper.tex")).toContainText("The end, from the phone.");
    await page.reload();
    await expect(recovered(page)).toContainText("paper.tex");
    await answer(recovered(page), "Restore them");
    await expect.poll(() => stored(page, "paper.tex")).toBe(`${MAIN}% from the laptop`);
  });

  test("is written again with what was typed when it was deleted", async ({ page }) => {
    await fileRow(page, "chapter.tex").click();
    await expect(source(page, "chapter.tex")).toBeVisible();
    const gone = await page.context().request.delete(api(base, `/latex/${project.id}/files/chapter.tex`), {
      headers: origin(base),
    });
    expect(gone.ok()).toBe(true);
    await typeAtEnd(page, "chapter.tex", "Typed later.");
    await expect(page.getByText(/^Saved/)).toBeVisible();
    await expect.poll(() => stored(page, "chapter.tex")).toBe(`${CHAPTER}Typed later.`);
    await expect(question(page)).toHaveCount(0);
  });

  test("isn't emptied by a new file of the same name", async ({ page }) => {
    await phoneWrites(page, "Written on the phone.\n", "notes.tex");
    await page.getByRole("button", { name: "+ New file" }).click();
    await page.getByRole("textbox", { name: "New file path" }).fill("notes.tex");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toContainText("A file already exists at that path.");
    expect(await stored(page, "notes.tex")).toBe("Written on the phone.\n");
    await fileRow(page, "notes.tex").click();
    await expect(source(page, "notes.tex")).toContainText("Written on the phone.");
  });
});
