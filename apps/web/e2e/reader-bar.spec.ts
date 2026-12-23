import type { Page } from "@playwright/test";

import { it, pageField } from "./devices";
import { expect, test } from "./fixtures";

test.describe.configure({ timeout: 90_000 });

/** A PDF of `pages` pages, each a chapter of its table of contents. */
function pdfWithContents(pages: number): Buffer {
  const page = (i: number): number => 4 + i;
  const text = (i: number): number => page(pages) + i;
  const outline = text(pages);
  const entry = (i: number): number => outline + 1 + i;
  const each = <T>(make: (i: number) => T): T[] => Array.from({ length: pages }, (_, i) => make(i));
  const words = (i: number): string => `BT /F1 18 Tf 60 500 Td (Chapter ${i + 1} begins here) Tj ET`;
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /Outlines ${outline} 0 R >>`,
    `<< /Type /Pages /Kids [${each((i) => `${page(i)} 0 R`).join(" ")}] /Count ${pages} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...each(
      (i) =>
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Contents ${text(i)} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    ),
    ...each((i) => `<< /Length ${words(i).length} >>\nstream\n${words(i)}\nendstream`),
    `<< /Type /Outlines /First ${entry(0)} 0 R /Last ${entry(pages - 1)} 0 R /Count ${pages} >>`,
    ...each((i) => {
      const before = i > 0 ? `/Prev ${entry(i - 1)} 0 R ` : "";
      const after = i < pages - 1 ? `/Next ${entry(i + 1)} 0 R ` : "";
      const title = `Chapter ${i + 1}, which has quite a long name`;
      return `<< /Title (${title}) /Parent ${outline} 0 R /Dest [${page(i)} 0 R /Fit] ${before}${after}>>`;
    }),
  ];
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(start).padStart(10, "0")} 00000 n \n`;
  });
  const size = `/Size ${objects.length + 1}`;
  return Buffer.from(
    `${file}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.join("")}trailer\n<< ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`,
    "latin1",
  );
}

/** What is wrong with the bar: a button whose middle is another's, or a control that is cut off. */
async function faultsOfTheBar(page: Page): Promise<string[]> {
  // The bar stays while something in it has the focus.
  await page.getByRole("button", { name: "Back to library" }).focus();
  await expect(page.locator("div.z-chrome")).toHaveCSS("opacity", "1");
  return page.locator("div.z-chrome > div").evaluate((bar) => {
    const faults: string[] = [];
    const nameOf = (el: Element | null): string => el?.closest("[aria-label]")?.getAttribute("aria-label") ?? "nothing";
    for (const control of bar.querySelectorAll("button, input")) {
      if (!control.checkVisibility()) continue;
      const box = control.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!control.contains(hit)) faults.push(`${nameOf(control)} lies under ${nameOf(hit)}`);
      const cell = [...bar.children].find((child) => child.contains(control))?.getBoundingClientRect() ?? box;
      if (box.left < cell.left - 0.5 || box.right > cell.right + 0.5) faults.push(`${nameOf(control)} is cut off`);
    }
    return faults;
  });
}

for (const [kind, pages] of [
  ["a PDF", 0],
  ["a PDF with a table of contents", 120],
  ["a PDF of more than a thousand pages", 1200],
  ["an EPUB", 0],
] as const) {
  it(`every button in the bar of ${kind} can be pressed, and the page field is whole`, async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload(
      kind === "an EPUB" ? "epub" : "pdf",
      pages > 0 ? pdfWithContents(pages) : undefined,
    );
    // The last page, where "100%" is the widest.
    if (pages > 0) await devices.readElsewhere(book, String(pages));
    await devices.openByAddress(book);
    if (pages > 0) {
      await expect(pageField(phone)).toHaveValue(String(pages));
      await expect(phone.getByRole("button", { name: "Table of contents" })).toBeAttached();
    }
    for (const width of [360, 390, 412, 639, 640, 700, 767, 768, 820, 895, 896, 1280]) {
      await phone.setViewportSize({ width, height: 800 });
      await expect.poll(() => faultsOfTheBar(phone), `at ${width} px`).toEqual([]);
    }
  });
}

test.describe("the settings on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  it("zoom, invert and scroll a PDF, and stay open", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.openByAddress(book);
    await expect(phone.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
    await phone.getByRole("button", { name: "Reader settings" }).tap();
    const settings = phone.getByRole("dialog", { name: "Reader settings" });
    const canvas = phone.locator("canvas").first();
    const before = (await canvas.boundingBox())?.width ?? 0;

    // Up to the largest, where the button goes out under the finger.
    for (let percent = 120; percent <= 300; percent += 20) {
      await settings.getByRole("button", { name: "Zoom in" }).tap();
      await expect(settings.getByText(`${percent}%`)).toBeVisible();
    }
    await expect(settings.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    await expect.poll(async () => (await canvas.boundingBox())?.width ?? 0).toBeGreaterThan(before * 2.5);
    await settings.getByRole("button", { name: "Zoom out" }).tap();
    await expect(settings.getByText("280%")).toBeVisible();

    await settings.getByRole("button", { name: "Invert colors (dark)" }).tap();
    await expect(settings.getByRole("button", { name: "Invert colors (dark)", pressed: true })).toBeVisible();
    await expect(settings.getByRole("button", { name: "Dark", exact: true, pressed: true })).toBeVisible();

    await settings.getByRole("button", { name: "Switch to scroll view" }).tap();
    await expect(settings.getByRole("button", { name: "Switch to paged view" })).toBeVisible();
    await expect.poll(() => phone.locator("canvas").count()).toBeGreaterThan(1);
  });

  it("switch an EPUB to scrolling", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("epub");
    await devices.openByAddress(book);
    await phone.getByRole("button", { name: "Reader settings" }).tap();
    const settings = phone.getByRole("dialog", { name: "Reader settings" });
    await settings.getByRole("button", { name: "Switch to scroll view" }).tap();
    await expect(settings.getByRole("button", { name: "Switch to paged view" })).toBeVisible();
    await expect(pageField(phone)).toHaveCount(0);
  });
});
