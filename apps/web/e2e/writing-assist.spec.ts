import { readFileSync } from "node:fs";
import type { Locator, Page, Request } from "@playwright/test";

import { expect, test } from "./fixtures";

interface InkLine {
  writer: string;
  language: "ro" | "en";
  n: number;
  text: string;
  xHeight: number;
  strokes: string[];
}

const INK = JSON.parse(readFileSync(new URL("./writing-assist-ink.json", import.meta.url), "utf8")) as {
  source: string;
  lines: InkLine[];
};
const EXACT_LINE = "Remember to water the plants";
const SWITCH = "Handwriting to text";
const UNCLEAR = "Couldn't read that clearly; the ink stays.";
const DIACRITICS = /[ăâîșțĂÂÎȘȚ]/u;

function exactLine(): InkLine {
  const line = INK.lines.find((l) => l.writer === "tst_UPV_W18" && l.language === "en" && l.text === EXACT_LINE);
  if (!line) throw new Error("the fixture lacks the exact-read line");
  return line;
}

function points(stroke: string): [number, number][] {
  const values = stroke.split(" ").map(Number);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < values.length; i += 2) out.push([values[i] ?? 0, values[i + 1] ?? 0]);
  return out;
}

function spiral(): [number, number][] {
  const turns = 5;
  const out: [number, number][] = [];
  for (let t = 0; t <= turns * 2 * Math.PI; t += 0.08) {
    const r = (0.075 * t) / (turns * 2 * Math.PI);
    out.push([0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)]);
  }
  return out;
}

function isReaderFile(request: Request): boolean {
  return (
    request.resourceType() === "fetch" &&
    /\/(latin-rec[^/]*\.onnx|ort-wasm-simd-threaded[^/]*\.wasm)$/.test(new URL(request.url()).pathname)
  );
}

async function openNewNote(page: Page, baseURL: string | undefined): Promise<void> {
  const base = baseURL ?? "http://localhost:5173/";
  const api = process.env.E2E_API_URL ?? new URL("/atrium-api", base).toString();
  const created = await page.context().request.post(`${api}/notes`, {
    headers: { Origin: new URL(base).origin },
    data: { title: "Writing assist" },
  });
  expect(created.ok(), "a note is created").toBe(true);
  const { id } = (await created.json()) as { id: string };
  await page.goto(`notes?note=${id}`);
  await expect(page.getByRole("textbox", { name: "Note title" })).toBeVisible();
}

function sheet(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden])').locator("xpath=..");
}

function inkPaths(page: Page): Locator {
  return page.locator('svg[viewBox^="0 0 1000 "]:not([aria-hidden]) path');
}

type Pen = (stroke: [number, number][]) => Promise<void>;

async function pen(page: Page, touch: boolean): Promise<{ draw: Pen; done: () => Promise<void> }> {
  const box = await sheet(page).boundingBox();
  if (!box) throw new Error("no sheet");
  const client = touch ? await page.context().newCDPSession(page) : null;
  const draw: Pen = async (stroke) => {
    const pixels = stroke
      .map(([x, y]) => [box.x + Math.round(x * box.width), box.y + Math.round(y * box.width)] as const)
      .filter((p, i, all) => i === 0 || p[0] !== all[i - 1]?.[0] || p[1] !== all[i - 1]?.[1]);
    const [first, ...rest] = pixels;
    if (!first) return;
    if (client) {
      const at = (x: number, y: number) => [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 0.5 }];
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(...first) });
      for (const [x, y] of rest) {
        await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x, y) });
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return;
    }
    await page.mouse.move(...first);
    await page.mouse.down();
    for (const [x, y] of rest) await page.mouse.move(x, y);
    await page.mouse.up();
  };
  return { draw, done: async () => void (await client?.detach()) };
}

async function drawLine(page: Page, line: InkLine, touch: boolean): Promise<void> {
  const { draw, done } = await pen(page, touch);
  for (const stroke of line.strokes) await draw(points(stroke));
  await done();
}

async function switchOn(page: Page): Promise<void> {
  // Below 768 px the switch is behind the fold, and the unfolded tools lie over the top of the page.
  const more = page.getByRole("button", { name: "More tools" });
  const folded = await more.isVisible();
  if (folded) await more.click();
  const toggle = page.getByRole("button", { name: SWITCH });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  if (folded) await page.getByRole("button", { name: "Fewer tools" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Getting the handwriting reader" })).toHaveCount(0, {
    timeout: 60_000,
  });
}

function editDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[y.length] ?? 0;
}

function keptDiacritics(reference: string, reading: string): { kept: number; total: number } {
  const x = [...reference];
  const y = [...reading];
  const cost = Array.from({ length: x.length + 1 }, (_, i) =>
    Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      const row = cost[i] ?? [];
      const up = cost[i - 1] ?? [];
      row[j] = Math.min((up[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (up[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
  }
  let kept = 0;
  let i = x.length;
  let j = y.length;
  while (i > 0 && j > 0) {
    const here = cost[i]?.[j] ?? 0;
    const same = x[i - 1] === y[j - 1];
    if (here === (cost[i - 1]?.[j - 1] ?? 0) + (same ? 0 : 1)) {
      if (same && DIACRITICS.test(x[i - 1] ?? "")) kept += 1;
      i -= 1;
      j -= 1;
    } else if (here === (cost[i - 1]?.[j] ?? 0) + 1) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  return { kept, total: x.filter((c) => DIACRITICS.test(c)).length };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

for (const size of [
  { name: "1280 × 800", viewport: { width: 1280, height: 800 }, touch: false, sheetWidth: 768 },
  { name: "390 × 844 with touch", viewport: { width: 390, height: 844 }, touch: true, sheetWidth: 358 },
]) {
  test.describe(`writing assist at ${size.name}`, () => {
    test.use({ viewport: size.viewport, hasTouch: size.touch, isMobile: size.touch });
    test.describe.configure({ timeout: 90_000 });

    test("a written line becomes a text box after the pause, and one Undo brings the ink back", async ({
      page,
      baseURL,
    }) => {
      await openNewNote(page, baseURL);
      expect((await sheet(page).boundingBox())?.width).toBe(size.sheetWidth);
      await switchOn(page);

      const line = exactLine();
      await drawLine(page, line, size.touch);
      const lifted = performance.now();
      const strokes = await inkPaths(page).count();
      expect(strokes).toBeGreaterThan(0);
      const box = page.locator("[data-textbox] textarea");
      await expect(box).toHaveValue(EXACT_LINE, { timeout: 15_000 });
      expect(performance.now() - lifted).toBeGreaterThanOrEqual(1500);
      await expect(inkPaths(page)).toHaveCount(0);

      await page.getByRole("button", { name: "Undo" }).click();
      await expect(box).toHaveCount(0);
      await expect(inkPaths(page)).toHaveCount(strokes);
    });

    test("a scribble stays ink and says so", async ({ page, baseURL }) => {
      await openNewNote(page, baseURL);
      await switchOn(page);
      const { draw, done } = await pen(page, size.touch);
      await draw(spiral());
      await done();
      const strokes = await inkPaths(page).count();
      await expect(page.getByRole("status").filter({ hasText: UNCLEAR })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("[data-textbox]")).toHaveCount(0);
      await expect(inkPaths(page)).toHaveCount(strokes);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(page.getByRole("status").filter({ hasText: UNCLEAR })).toHaveCount(0, { timeout: 6_000 });
    });
  });
}

test("the switch is off in a fresh browser and survives a reload", async ({ page, baseURL }) => {
  await openNewNote(page, baseURL);
  const toggle = page.getByRole("button", { name: SWITCH });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: SWITCH })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: SWITCH }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: SWITCH })).toHaveAttribute("aria-pressed", "false");
});

test("opening the editor fetches no reader files, and the first press fetches each once", async ({ page, baseURL }) => {
  const fetched: string[] = [];
  page.context().on("request", (request) => {
    if (isReaderFile(request)) fetched.push(new URL(request.url()).pathname);
  });
  await openNewNote(page, baseURL);
  await page.waitForTimeout(1500);
  expect(fetched, "the editor opened with the switch off").toEqual([]);

  await switchOn(page);
  expect(fetched.filter((p) => p.endsWith(".onnx"))).toHaveLength(1);
  expect(fetched.filter((p) => p.endsWith(".wasm"))).toHaveLength(1);

  fetched.length = 0;
  await page.reload();
  await expect(page.getByRole("button", { name: SWITCH })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1500);
  expect(fetched, "the editor opened with the switch on").toEqual([]);
});

test("the 24 fixture lines through the browser's reader", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  await openNewNote(page, baseURL);
  await switchOn(page);
  const url = page.workers()[0]?.url() ?? "";
  expect(url, "the reader's worker runs").not.toBe("");
  await page.evaluate(async (url) => {
    const worker = new Worker(url, { type: "module" });
    await new Promise<void>((resolve, reject) =>
      worker.addEventListener(
        "message",
        (e: MessageEvent<{ kind: string }>) => (e.data.kind === "ready" ? resolve() : reject(new Error(e.data.kind))),
        { once: true },
      ),
    );
    (window as unknown as { readerBench: Worker }).readerBench = worker;
  }, url);

  const rows: { px: number; line: InkLine; text: string; confidence: number }[] = [];
  for (const px of [768, 358]) {
    const atPixels = (n: number) => Math.round((Math.round(n * px) / px) * 1e4) / 1e4;
    const lines = INK.lines.map((line) =>
      line.strokes.map((stroke) => points(stroke).map(([x, y]) => [atPixels(x), atPixels(y), 0.5])),
    );
    const readings = await page.evaluate(async (lines) => {
      const worker = (window as unknown as { readerBench: Worker }).readerBench;
      const out: { text: string; confidence: number }[] = [];
      for (const [id, line] of lines.entries()) {
        out.push(
          await new Promise((resolve) => {
            const on = (
              e: MessageEvent<{ kind: string; id: number; readings: { text: string; confidence: number }[] }>,
            ) => {
              if (e.data.kind !== "read" || e.data.id !== id) return;
              worker.removeEventListener("message", on);
              resolve(e.data.readings[0] ?? { text: "", confidence: 0 });
            };
            worker.addEventListener("message", on);
            worker.postMessage({ id, lines: [line] });
          }),
        );
      }
      return out;
    }, lines);
    readings.forEach((reading, i) => {
      const line = INK.lines[i];
      if (line) rows.push({ px, line, ...reading });
    });
  }

  const timings: number[] = [];
  for (const worker of page.workers()) {
    timings.push(
      ...(await worker.evaluate(() => performance.getEntriesByName("handwriting-line").map((entry) => entry.duration))),
    );
  }
  await page.evaluate(() => (window as unknown as { readerBench: Worker }).readerBench.terminate());

  const cer = (list: typeof rows) =>
    list.reduce((sum, r) => sum + editDistance(r.line.text, r.text), 0) /
    Math.max(
      1,
      list.reduce((sum, r) => sum + [...r.line.text].length, 0),
    );
  const marks = (list: typeof rows) =>
    list
      .map((r) => keptDiacritics(r.line.text, r.text))
      .reduce((sum, m) => ({ kept: sum.kept + m.kept, total: sum.total + m.total }), { kept: 0, total: 0 });
  for (const px of [768, 358]) {
    for (const language of ["en", "ro"] as const) {
      const group = rows.filter((r) => r.px === px && r.line.language === language);
      const passed = group.filter((r) => r.confidence >= 0.85);
      const all = marks(group);
      const gated = marks(passed);
      console.log(
        `${px} px ${language}: CER ${(100 * cer(group)).toFixed(1)}% over ${group.length} lines; ${passed.length} ` +
          `at 0.85, CER ${(100 * cer(passed)).toFixed(1)}%; diacritics read ${all.kept} of ${all.total}, ` +
          `past the gate ${gated.kept} of ${gated.total}`,
      );
    }
  }
  for (const r of rows) {
    console.log(`${r.px} ${r.line.writer} ${r.line.language}${r.line.n} ${r.confidence.toFixed(3)} ${r.text}`);
  }
  const typical = median(timings);
  console.log(`median time per line ${typical.toFixed(1)} ms over ${timings.length} lines`);

  const exact = rows.filter((r) => r.line.text === EXACT_LINE && r.line.writer === "tst_UPV_W18");
  expect(exact.map((r) => r.text)).toEqual([EXACT_LINE, EXACT_LINE]);
  expect(exact.every((r) => r.confidence >= 0.85)).toBe(true);
  expect(timings).toHaveLength(2 * INK.lines.length);
  expect(typical).toBeLessThanOrEqual(200);
});
