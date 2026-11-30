import { before, after, describe, it } from "node:test";
import assert from "node:assert/strict";
import AdmZip from "adm-zip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { attachmentDisposition } from "../src/lib/content-disposition.js";
import { buildTestApp, type TestApp } from "./harness.js";

// Download saves what the reader and the editor already show, under a name made from the title. The name travels
// twice (an ASCII fallback and the real UTF-8 name), so a Romanian title survives; a draft that is not yours is a 404.

const TITLE = "Încercări și țeluri";
const AUTHOR = "Ion Creangă";

const document = (body: string) => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

async function fixturePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(TITLE);
  doc.setAuthor(AUTHOR);
  const page = doc.addPage([300, 400]);
  page.drawText("download fixture", { x: 40, y: 340, size: 18, font: await doc.embedFont(StandardFonts.Helvetica) });
  return Buffer.from(await doc.save());
}

function multipart(filename: string, contentType: string, bytes: Buffer) {
  const boundary = "----atriumtestboundary";
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, bytes, tail]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

describe("the Content-Disposition helper", () => {
  it("pairs an ASCII fallback with the real UTF-8 name", () => {
    assert.equal(
      attachmentDisposition("Încercări și țeluri", "epub", "download"),
      "attachment; filename=\"Incercari si teluri.epub\"; filename*=UTF-8''%C3%8Encerc%C4%83ri%20%C8%99i%20%C8%9Beluri.epub",
    );
  });

  it("drops what a file system refuses and falls back when nothing is left", () => {
    assert.match(attachmentDisposition('a/b:"c"', "zip", "draft"), /^attachment; filename="abc\.zip"/);
    assert.match(attachmentDisposition("日本語", "zip", "draft"), /^attachment; filename="draft\.zip"/);
    assert.match(attachmentDisposition("", "zip", "draft"), /filename\*=UTF-8''draft\.zip$/);
  });

  it("escapes the characters the extended grammar leaves out", () => {
    assert.match(
      attachmentDisposition("it's (a) test", "pdf", "x"),
      /filename\*=UTF-8''it%27s%20%28a%29%20test\.pdf$/,
    );
  });
});

describe("download", () => {
  let t: TestApp;
  let owner: string;
  let stranger: string;
  let bookId: string;
  let pdf: Buffer;
  let project: string;
  let draftOnly: string;
  let publishedBook: string;
  let v1: string;

  const get = (cookie: string, url: string) => t.app.inject({ method: "GET", url, headers: { cookie } });

  before(async () => {
    t = await buildTestApp();
    owner = await t.signIn("subject-owner");
    stranger = await t.signIn("subject-stranger");
    pdf = await fixturePdf();

    const body = multipart("fixture.pdf", "application/pdf", pdf);
    const up = await t.app.inject({
      method: "POST",
      url: "/library",
      headers: { cookie: owner, ...body.headers },
      payload: body.payload,
    });
    assert.equal(up.statusCode, 201, up.body);
    bookId = up.json().id;

    const created = await t.app.inject({
      method: "POST",
      url: "/latex",
      headers: { cookie: owner },
      payload: { title: TITLE },
    });
    assert.equal(created.statusCode, 201, created.body);
    project = created.json().id;
    const write = await t.app.inject({
      method: "PUT",
      url: `/latex/${project}/files/main.tex`,
      headers: { cookie: owner, "content-type": "text/plain" },
      payload: document("First edition."),
    });
    assert.equal(write.statusCode, 200, write.body);

    const never = await t.app.inject({
      method: "POST",
      url: "/latex",
      headers: { cookie: owner },
      payload: { title: "Never" },
    });
    draftOnly = never.json().id;
  });
  after(async () => {
    await t.close();
  });

  it("a library file stays inline without ?download=1", async () => {
    const res = await get(owner, `/library/${bookId}/file`);
    assert.equal(res.statusCode, 200);
    assert.match(String(res.headers["content-disposition"]), /^inline; filename="/);
  });

  it("?download=1 saves the same bytes as an attachment named from the title and the author", async () => {
    const book = (await get(owner, `/library/${bookId}`)).json() as { title: string; author: string | null };
    const res = await get(owner, `/library/${bookId}/file?download=1`);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.rawPayload, pdf);
    const header = String(res.headers["content-disposition"]);
    assert.match(header, /^attachment; filename="/);
    const expected = book.author ? `${book.title} - ${book.author}` : book.title;
    assert.ok(header.includes(`filename*=UTF-8''${encodeURIComponent(`${expected}.pdf`)}`), header);
  });

  it("an unknown item is still a 404", async () => {
    assert.equal((await get(owner, "/library/nope/file?download=1")).statusCode, 404);
  });

  it("a draft's source is a zip of its tree, named from the title", async () => {
    const res = await get(owner, `/latex/${project}/source.zip`);
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.headers["content-type"], "application/zip");
    const header = String(res.headers["content-disposition"]);
    assert.match(header, /^attachment; filename="Incercari si teluri\.zip"; filename\*=UTF-8''/);
    assert.ok(header.includes(encodeURIComponent(`${TITLE}.zip`)), header);
    const zip = new AdmZip(res.rawPayload);
    assert.equal(zip.readAsText("main.tex"), document("First edition."));
  });

  it("someone else's draft is a 404 for the source and the PDF", async () => {
    for (const url of [`/latex/${project}/source.zip`, `/latex/${project}/pdf?download=1`]) {
      const res = await get(stranger, url);
      assert.equal(res.statusCode, 404, url);
    }
  });

  it("the PDF is a 404 until the draft has compiled, then an attachment", async () => {
    assert.equal((await get(owner, `/latex/${draftOnly}/pdf?download=1`)).statusCode, 404);

    const compiled = await t.app.inject({
      method: "POST",
      url: `/latex/${project}/compile`,
      headers: { cookie: owner },
    });
    assert.equal(compiled.statusCode, 200, compiled.body);
    const inline = await get(owner, `/latex/${project}/pdf`);
    assert.equal(inline.headers["content-disposition"], 'inline; filename="out.pdf"');
    const res = await get(owner, `/latex/${project}/pdf?download=1`);
    assert.equal(res.statusCode, 200);
    assert.equal(res.rawPayload.subarray(0, 5).toString(), "%PDF-");
    assert.match(String(res.headers["content-disposition"]), /^attachment; filename="Incercari si teluri\.pdf"/);
  });

  it("a published book downloads the version asked for, as a PDF named from the title", async () => {
    const first = await t.app.inject({ method: "POST", url: `/latex/${project}/publish`, headers: { cookie: owner } });
    assert.ok([200, 201].includes(first.statusCode), first.body);
    publishedBook = first.json().book.id;
    v1 = first.json().version.id;
    await t.app.inject({
      method: "PUT",
      url: `/latex/${project}/files/main.tex`,
      headers: { cookie: owner, "content-type": "text/plain" },
      payload: document("Second edition."),
    });
    const second = await t.app.inject({ method: "POST", url: `/latex/${project}/publish`, headers: { cookie: owner } });
    assert.ok([200, 201].includes(second.statusCode), second.body);

    const old = await get(owner, `/library/${publishedBook}/file?version=${v1}&download=1`);
    assert.equal(old.statusCode, 200);
    const current = await get(owner, `/library/${publishedBook}/file?download=1`);
    assert.notDeepEqual(old.rawPayload, current.rawPayload);
    for (const res of [old, current]) {
      assert.match(String(res.headers["content-disposition"]), /^attachment; filename="Incercari si teluri\.pdf"/);
    }
  });

  it("a version of another book is a 404 with ?download=1 too", async () => {
    const res = await get(owner, `/library/${bookId}/file?version=${v1}&download=1`);
    assert.equal(res.statusCode, 404);
  });
});
