import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { PAGE_ASPECT, notePageSchema, pageAspect, type NotePage } from "@ebook-reader/shared";
import { knex } from "../src/db/knex.js";
import { renderNotePdf } from "../src/features/notes/note-pdf.service.js";
import { buildTestApp, type TestApp } from "./harness.js";

const A4_SHORT = 595.28;
const A4_LONG = 841.89;

const RED = "#d00000";

function page(orientation: NotePage["orientation"], strokes: NotePage["strokes"] = []): NotePage {
  return { strokes, texts: [], template: "blank", orientation };
}

function dot(x: number, y: number): NotePage["strokes"][number] {
  return {
    tool: "pen",
    color: RED,
    size: 0.012,
    points: [
      [x, y - 0.004, 0.5],
      [x, y, 0.5],
      [x, y + 0.004, 0.5],
    ],
  };
}

async function mediaBoxes(bytes: Uint8Array): Promise<[number, number][]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const box = p.getMediaBox();
    return [Math.round(box.width * 100) / 100, Math.round(box.height * 100) / 100];
  });
}

async function renderPage(bytes: Uint8Array, pageNumber: number) {
  const { pdf } = await import("pdf-to-img");
  const doc = await pdf(Buffer.from(bytes), { scale: 1 });
  try {
    const png = await doc.getPage(pageNumber);
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return {
      width: info.width,
      height: info.height,
      isRed: (x: number, y: number) => {
        const i = (Math.round(y) * info.width + Math.round(x)) * 3;
        return (data[i] ?? 0) > 150 && (data[i + 1] ?? 255) < 90 && (data[i + 2] ?? 255) < 90;
      },
    };
  } finally {
    await doc.destroy();
  }
}

describe("page orientation", () => {
  it("a stored page without the field parses as portrait, and the helper gives each shape", () => {
    const old = notePageSchema.parse({ strokes: [], texts: [], template: "ruled" });
    assert.equal(old.orientation, "portrait");
    assert.equal(pageAspect(old), PAGE_ASPECT);
    const wide = notePageSchema.parse({ strokes: [], texts: [], orientation: "landscape" });
    assert.equal(wide.orientation, "landscape");
    assert.equal(wide.template, "blank");
    assert.equal(pageAspect(wide), 1 / PAGE_ASPECT);
    assert.equal(pageAspect({}), PAGE_ASPECT, "a page with no field at all reads as portrait");
  });

  it("a mixed note exports one A4 portrait and one A4 landscape page", async () => {
    const bytes = await renderNotePdf("Mixed", [page("portrait"), page("landscape")]);
    assert.deepEqual(await mediaBoxes(bytes), [
      [A4_SHORT, A4_LONG],
      [A4_LONG, A4_SHORT],
    ]);
  });

  it("ink near the right edge of a landscape page lands inside it, scaled by that page's width", async () => {
    const bytes = await renderNotePdf("Edge", [page("landscape", [dot(0.97, 0.3)])]);
    const sheet = await renderPage(bytes, 1);
    assert.ok(Math.abs(sheet.width - A4_LONG) < 1.5 && Math.abs(sheet.height - A4_SHORT) < 1.5, "a wide sheet");
    const x = 0.97 * A4_LONG;
    const y = 0.3 * A4_LONG;
    assert.ok(x > A4_SHORT + 100, "the spot lies past a portrait page's width");
    assert.ok(sheet.isRed(x, y), `ink at ${Math.round(x)},${Math.round(y)}`);
    assert.ok(!sheet.isRed(0.97 * A4_SHORT, 0.3 * A4_SHORT), "nothing where a portrait scale would have put it");
  });
});

describe("page orientation through the notes routes", () => {
  let t: TestApp;
  let cookie: string;

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-orientation");
  });
  after(async () => {
    await t.close();
  });

  const inject = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

  it("a note stored before orientation opens as portrait, exports portrait, and its stored JSON stays as it was", async () => {
    const id = (await inject("POST", "/notes", { title: "Old" })).json().id as string;
    const stored = JSON.stringify([{ strokes: [dot(0.5, 0.5)], texts: [], template: "grid" }]);
    await knex("notes").where({ id }).update({ data: stored });

    const res = await inject("GET", `/notes/${id}`);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json().pages, [
      { strokes: [dot(0.5, 0.5)], texts: [], template: "grid", orientation: "portrait" },
    ]);

    const pdf = await inject("GET", `/notes/${id}/export.pdf`);
    assert.equal(pdf.statusCode, 200);
    assert.deepEqual(await mediaBoxes(pdf.rawPayload), [[A4_SHORT, A4_LONG]]);

    const row = await knex("notes").where({ id }).first("data");
    assert.equal(row.data, stored, "reading a note never rewrites it");
  });

  it("a landscape page saves, reloads and exports as landscape beside a portrait one", async () => {
    const id = (await inject("POST", "/notes", { title: "Mixed" })).json().id as string;
    const pages = [page("portrait"), page("landscape", [dot(0.9, 0.6)])];
    const saved = await inject("PATCH", `/notes/${id}`, { pages });
    assert.equal(saved.statusCode, 200, saved.body);

    const reloaded = (await inject("GET", `/notes/${id}`)).json();
    assert.deepEqual(
      reloaded.pages.map((p: NotePage) => p.orientation),
      ["portrait", "landscape"],
    );
    assert.deepEqual(Object.keys(reloaded.pages[1]), ["strokes", "texts", "template", "orientation"]);

    const pdf = await inject("GET", `/notes/${id}/export.pdf`);
    assert.deepEqual(await mediaBoxes(pdf.rawPayload), [
      [A4_SHORT, A4_LONG],
      [A4_LONG, A4_SHORT],
    ]);
  });
});
