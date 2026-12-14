import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";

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
  for (const [path, text] of [
    ["main.tex", main],
    ["chapter.tex", CHAPTER],
  ] as const) {
    const written = await request.put(api(baseURL, `/latex/${project.id}/files/${path}`), {
      headers: { ...origin(baseURL), "Content-Type": "text/plain; charset=utf-8" },
      data: text,
    });
    expect(written.ok(), `${path} is written`).toBe(true);
  }
  return project;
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
