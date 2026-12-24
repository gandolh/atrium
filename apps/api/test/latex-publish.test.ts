import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import AdmZip from "adm-zip";
import { DOCUMENT_VERSIONS_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type TestApp } from "./harness.js";

const document = (body: string) => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`;

type Undo = () => unknown;
type Arm = () => Undo | Promise<Undo>;
interface Published {
  book: { id: string; title: string; format: string; source: string; sourceId: string | null; sizeBytes: number };
  version: { id: string; versionNo: number; sizeBytes: number };
}

/** Every entry of a folder by name, a file as the hash of its bytes. A folder that isn't there has none. */
const filesIn = (dir: string): Record<string, string> => {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .sort()
      .map((name) => {
        const path = join(dir, name);
        const isFile = lstatSync(path).isFile();
        return [name, isFile ? createHash("sha256").update(readFileSync(path)).digest("hex") : "not a file"];
      }),
  );
};

/** What publishing writes: the rows of its four tables and the files of its three folders. */
const state = async () => ({
  books: await knex("books").select("id", "title", "size_bytes", "source", "source_id").orderBy("id"),
  versions: await knex("document_versions").select("id", "book_id", "version_no").orderBy("id"),
  links: await knex("latex_projects").select("id", "published_book_id").orderBy("id"),
  places: await knex("reading_progress").select().orderBy(["book_id", "profile_id"]),
  versionFiles: filesIn(DOCUMENT_VERSIONS_DIR),
  libraryFiles: filesIn(LIBRARY_FILES_DIR),
  covers: filesIn(THUMBNAILS_DIR),
});

/** The database refuses one kind of write. */
const refuse =
  (name: string, write: string): Arm =>
  async () => {
    await knex.raw(`CREATE TRIGGER ${name} BEFORE ${write} BEGIN SELECT RAISE(ABORT, 'forced'); END`);
    return () => knex.raw(`DROP TRIGGER ${name}`);
  };

/** No new file can be made in the folder. The files in it stay readable. */
const readOnly =
  (dir: string): Arm =>
  () => {
    mkdirSync(dir, { recursive: true });
    chmodSync(dir, 0o500);
    return () => chmodSync(dir, 0o700);
  };

/** The folder isn't there and can't be made. What was in it comes back afterwards. */
const cannotBeMade =
  (dir: string): Arm =>
  () => {
    const aside = `${dir}.aside`;
    const had = existsSync(dir);
    if (had) renameSync(dir, aside);
    chmodSync(dirname(dir), 0o500);
    return () => {
      chmodSync(dirname(dir), 0o700);
      if (had) renameSync(aside, dir);
    };
  };

/**
 * The archive's write fails while the PDF's, just before it, succeeds. The version's row is the first thing a save
 * writes and its id names both files, so the database calls back as the row goes in and a link that leads nowhere
 * takes the archive's name. The PDF is written beside it, the archive's write follows the link and finds no folder,
 * and a removal afterwards takes the link away. Taking the block off fails when no link was ever placed.
 */
const archiveCannotBeWritten: Arm = async () => {
  let placed = false;
  const connection = (await knex.client.acquireConnection()) as {
    function(name: string, run: (versionId: string) => number): unknown;
  };
  connection.function("block_archive", (versionId) => {
    mkdirSync(DOCUMENT_VERSIONS_DIR, { recursive: true });
    symlinkSync(join("no-such-folder", "archive.zip"), join(DOCUMENT_VERSIONS_DIR, `${versionId}.zip`));
    placed = true;
    return 1;
  });
  await knex.client.releaseConnection(connection);
  await knex.raw(
    "CREATE TRIGGER block_archive AFTER INSERT ON document_versions BEGIN SELECT block_archive(NEW.id); END",
  );
  return async () => {
    await knex.raw("DROP TRIGGER block_archive");
    assert.ok(placed, "no link took the archive's name, so some other step failed");
  };
};

/** Another save of the same project finishes between this one's new book and its link to the project. */
const anotherSaveWins =
  (rivalBook: string): Arm =>
  async () => {
    await knex.raw(
      `CREATE TRIGGER rival_save AFTER INSERT ON books WHEN NEW.source = 'latex'
       BEGIN UPDATE latex_projects SET published_book_id = '${rivalBook}' WHERE id = NEW.source_id; END`,
    );
    return () => knex.raw("DROP TRIGGER rival_save");
  };

describe("saving a LaTeX project to the gallery", () => {
  let t: TestApp;
  let cookie: string;

  const inject = (
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    extra: Record<string, unknown> = {},
    as = cookie,
  ) => t.app.inject({ method, url, ...extra, headers: { cookie: as, ...((extra.headers as object) ?? {}) } });
  const newProject = async (title: string) => {
    const res = await inject("POST", "/latex", { payload: { title } });
    assert.equal(res.statusCode, 201, res.body);
    return res.json<{ id: string }>().id;
  };
  const write = async (project: string, body: string) => {
    const res = await inject("PUT", `/latex/${project}/files/main.tex`, {
      headers: { "content-type": "text/plain" },
      payload: document(body),
    });
    assert.ok(res.statusCode < 300, res.body);
  };
  const publish = (project: string, as = cookie) => inject("POST", `/latex/${project}/publish`, {}, as);
  const published = async (project: string, status: 200 | 201) => {
    const res = await publish(project);
    assert.equal(res.statusCode, status, res.body);
    return res.json<Published>();
  };
  const publishWhile = async (arm: Arm, project: string) => {
    const disarm = await arm();
    try {
      return await publish(project);
    } finally {
      await disarm();
    }
  };
  const linkOf = async (project: string) => {
    const projects = (await inject("GET", "/latex")).json<{ id: string; publishedBookId: string | null }[]>();
    return projects.find((row) => row.id === project)?.publishedBookId;
  };
  const versionsOf = async (book: string) => {
    const body = (await inject("GET", `/library/${book}/versions`)).json<{ versions: Published["version"][] }>();
    return body.versions.map((version) => [version.id, version.versionNo]);
  };
  const versionPdf = (id: string) => readFileSync(join(DOCUMENT_VERSIONS_DIR, `${id}.pdf`));
  const archivedText = (id: string) => new AdmZip(join(DOCUMENT_VERSIONS_DIR, `${id}.zip`)).readAsText("main.tex");
  const libraryPdf = (book: string) => readFileSync(join(LIBRARY_FILES_DIR, `${book}.pdf`));

  before(async () => {
    t = await buildTestApp();
    cookie = await t.signIn("subject-publisher");
  });
  after(async () => {
    await t.close();
  });

  it("the first save makes a book, version 1 and their files", async () => {
    const project = await newProject("Field notes");
    await write(project, "First text.");

    const { book, version } = await published(project, 201);
    assert.deepEqual(
      { title: book.title, format: book.format, source: book.source, sourceId: book.sourceId },
      { title: "Field notes", format: "pdf", source: "latex", sourceId: project },
    );
    assert.equal(version.versionNo, 1);

    const pdf = versionPdf(version.id);
    assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.equal(version.sizeBytes, pdf.byteLength);
    assert.equal(book.sizeBytes, pdf.byteLength);
    assert.ok(libraryPdf(book.id).equals(pdf), "the library file is the version's PDF");
    assert.equal(archivedText(version.id), document("First text."));

    assert.equal(await linkOf(project), book.id);
    assert.deepEqual(await versionsOf(book.id), [[version.id, 1]]);
  });

  it("a second save adds version 2 to the same book, and the library file follows it", async () => {
    const project = await newProject("Two drafts");
    await write(project, "Old text.");
    const first = await published(project, 201);
    const firstPdf = versionPdf(first.version.id);

    await write(project, "New text, a good deal longer than the old one was.");
    const second = await published(project, 200);
    assert.equal(second.book.id, first.book.id);
    assert.equal(second.version.versionNo, 2);
    assert.deepEqual(await versionsOf(first.book.id), [
      [second.version.id, 2],
      [first.version.id, 1],
    ]);

    const secondPdf = versionPdf(second.version.id);
    assert.ok(!secondPdf.equals(firstPdf), "the two versions are different documents");
    assert.ok(libraryPdf(first.book.id).equals(secondPdf), "the library file is the newest version's PDF");
    assert.ok(versionPdf(first.version.id).equals(firstPdf), "the older version's PDF is untouched");
    assert.equal(archivedText(first.version.id), document("Old text."));
    assert.equal(archivedText(second.version.id), document("New text, a good deal longer than the old one was."));
    assert.equal(
      (await inject("GET", `/library/${first.book.id}`)).json<{ sizeBytes: number }>().sizeBytes,
      secondPdf.byteLength,
    );
  });

  it("a document that doesn't compile saves nothing", async () => {
    const project = await newProject("Broken");
    const res0 = await inject("PUT", `/latex/${project}/files/main.tex`, {
      headers: { "content-type": "text/plain" },
      payload: "\\documentclass{article}\n\\begin{document}\n\\begin{itemize}\n\\end{document}\n",
    });
    assert.ok(res0.statusCode < 300, res0.body);
    const before = await state();

    const res = await publish(project);
    assert.equal(res.statusCode, 422, res.body);
    assert.equal(res.json<{ error: string }>().error, "COMPILE_FAILED");
    assert.deepEqual(await state(), before);
  });

  it("another account's project is not found, and nothing is saved", async () => {
    const project = await newProject("Private");
    const before = await state();

    const res = await publish(project, await t.signIn("subject-stranger"));
    assert.equal(res.statusCode, 404, res.body);
    assert.deepEqual(await state(), before);
  });

  describe("a first save that fails", () => {
    const steps: [what: string, arm: Arm][] = [
      ["the book's row", refuse("refuse_book", "INSERT ON books")],
      ["the version's row", refuse("refuse_version", "INSERT ON document_versions")],
      ["the versions folder", cannotBeMade(DOCUMENT_VERSIONS_DIR)],
      ["the version's PDF", readOnly(DOCUMENT_VERSIONS_DIR)],
      ["the version's archive", archiveCannotBeWritten],
      ["the library folder", cannotBeMade(LIBRARY_FILES_DIR)],
      ["the library file", readOnly(LIBRARY_FILES_DIR)],
      ["the book's size and title", refuse("refuse_book_update", "UPDATE ON books")],
    ];
    for (const [what, arm] of steps) {
      it(`at ${what} leaves no book, no version and no file, and the next save works`, async () => {
        const project = await newProject(`Fails at ${what}`);
        const before = await state();

        const res = await publishWhile(arm, project);
        assert.equal(res.statusCode, 500, res.body);
        assert.deepEqual(res.json(), { error: "INTERNAL" });
        assert.deepEqual(await state(), before);

        const { book, version } = await published(project, 201);
        assert.equal(version.versionNo, 1);
        assert.equal(await linkOf(project), book.id);
      });
    }

    it("because another save of the project finished first answers PUBLISH_RACED and takes its own book back", async () => {
      const rival = (await published(await newProject("Rival"), 201)).book.id;
      const project = await newProject("Raced");
      const before = await state();

      const res = await publishWhile(anotherSaveWins(rival), project);
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json<{ error: string }>().error, "PUBLISH_RACED");
      assert.deepEqual(await state(), {
        ...before,
        links: before.links.map((link) => (link.id === project ? { id: project, published_book_id: rival } : link)),
      });
    });

    it("at the project's link to the book answers 500 and leaves the new book's row behind", async () => {
      const project = await newProject("Unlinked");
      const before = await state();

      const res = await publishWhile(refuse("refuse_link", "UPDATE OF published_book_id ON latex_projects"), project);
      assert.equal(res.statusCode, 500, res.body);
      const after = await state();
      const left = after.books.filter((row) => !before.books.some((old) => old.id === row.id));
      assert.deepEqual(
        left.map((row) => [row.title, row.source_id]),
        [["Unlinked", project]],
      );
      assert.deepEqual({ ...after, books: before.books }, before);
    });
  });

  describe("a second save that fails", () => {
    let project: string;
    let book: string;
    let saved = 1;

    before(async () => {
      project = await newProject("Long paper");
      await write(project, "The text of version 1.");
      book = (await published(project, 201)).book.id;
    });

    const failing = async (arm: Arm) => {
      await write(
        project,
        `The text after ${saved} saved versions, with more words each time: ${"more ".repeat(saved)}`,
      );
      const before = await state();
      const res = await publishWhile(arm, project);
      assert.equal(res.statusCode, 500, res.body);
      assert.deepEqual(res.json(), { error: "INTERNAL" });
      return { before, after: await state() };
    };
    const nextSaveWorks = async () => {
      const next = await published(project, 200);
      saved += 1;
      assert.equal(next.book.id, book);
      assert.equal(next.version.versionNo, saved);
      assert.ok(libraryPdf(book).equals(versionPdf(next.version.id)));
    };

    const steps: [what: string, arm: Arm][] = [
      ["the version's row", refuse("refuse_version", "INSERT ON document_versions")],
      ["the versions folder", cannotBeMade(DOCUMENT_VERSIONS_DIR)],
      ["the version's PDF", readOnly(DOCUMENT_VERSIONS_DIR)],
      ["the version's archive", archiveCannotBeWritten],
      ["the library folder", cannotBeMade(LIBRARY_FILES_DIR)],
      ["the library file", readOnly(LIBRARY_FILES_DIR)],
    ];
    for (const [what, arm] of steps) {
      it(`at ${what} leaves the book, its versions and every file as they were, and the next save works`, async () => {
        const { before, after } = await failing(arm);
        assert.deepEqual(after, before);
        await nextSaveWorks();
      });
    }

    it("at the book's size and title takes the version back but leaves its PDF as the library file", async () => {
      const name = `${book}.pdf`;
      const { before, after } = await failing(refuse("refuse_book_update", "UPDATE ON books"));
      assert.notEqual(after.libraryFiles[name], before.libraryFiles[name]);
      assert.deepEqual(
        { ...after, libraryFiles: { ...after.libraryFiles, [name]: before.libraryFiles[name] } },
        before,
      );
      await nextSaveWorks();
    });

    it("at moving readers off the old version answers 500 with the new version saved and their places kept", async () => {
      const newest = (await versionsOf(book))[0]?.[0];
      const place = { progress: 0.5, locator: "3", versionId: newest };
      assert.equal((await inject("PATCH", `/library/${book}/progress`, { payload: place })).statusCode, 200);

      const { before, after } = await failing(refuse("refuse_place", "UPDATE ON reading_progress"));
      saved += 1;
      const added = after.versions.filter((row) => !before.versions.some((old) => old.id === row.id));
      assert.deepEqual(
        added.map((row) => [row.book_id, row.version_no]),
        [[book, saved]],
      );
      assert.ok(libraryPdf(book).equals(versionPdf(String(added[0]?.id))));
      assert.deepEqual(after.places, before.places);
      assert.equal(after.places.find((row) => row.book_id === book)?.version_id, newest);
    });
  });

  describe("deleting a version", () => {
    let project: string;
    let book: string;
    let one: string;
    let two: string;
    let three: string;

    before(async () => {
      project = await newProject("Three drafts");
      await write(project, "One.");
      const first = await published(project, 201);
      book = first.book.id;
      one = first.version.id;
      await write(project, "Two, with a second sentence. And a third.");
      two = (await published(project, 200)).version.id;
    });

    it("the newest: its row and files go, and the library file goes back to the one before", async () => {
      assert.ok(libraryPdf(book).equals(versionPdf(two)));

      assert.equal((await inject("DELETE", `/library/${book}/versions/${two}`)).statusCode, 204);
      assert.deepEqual(await versionsOf(book), [[one, 1]]);
      assert.deepEqual(
        readdirSync(DOCUMENT_VERSIONS_DIR).filter((name) => name.startsWith(two)),
        [],
      );
      assert.ok(libraryPdf(book).equals(versionPdf(one)), "the library file is the remaining version's PDF");
      assert.equal(archivedText(one), document("One."));
    });

    it("an older one: its row and files go, and the library file stays on the newest", async () => {
      await write(project, "Three, the longest of them all, by a few more words than the others.");
      const next = await published(project, 200);
      three = next.version.id;
      assert.equal(next.version.versionNo, 2);
      const newestPdf = versionPdf(three);

      assert.equal((await inject("DELETE", `/library/${book}/versions/${one}`)).statusCode, 204);
      assert.deepEqual(await versionsOf(book), [[three, 2]]);
      assert.deepEqual(
        readdirSync(DOCUMENT_VERSIONS_DIR).filter((name) => name.startsWith(one)),
        [],
      );
      assert.ok(libraryPdf(book).equals(newestPdf));
    });

    it("another book's version, or an unknown book, is not found and nothing goes", async () => {
      const other = await published(await newProject("Another paper"), 201);
      const before = await state();

      const wrongBook = await inject("DELETE", `/library/${book}/versions/${other.version.id}`);
      assert.equal(wrongBook.statusCode, 404);
      assert.deepEqual(wrongBook.json(), { error: "Version not found." });
      const noBook = await inject("DELETE", `/library/no-such-book/versions/${three}`);
      assert.equal(noBook.statusCode, 404);
      assert.deepEqual(noBook.json(), { error: "Book not found." });
      assert.deepEqual(await state(), before);
    });

    it("the last one takes the book out of the library, and the project can be saved as a new book", async () => {
      assert.equal((await inject("DELETE", `/library/${book}/versions/${three}`)).statusCode, 204);

      assert.equal((await inject("GET", `/library/${book}`)).statusCode, 404);
      const left = await state();
      assert.equal(left.libraryFiles[`${book}.pdf`], undefined);
      assert.equal(left.covers[`${book}.jpg`], undefined);
      assert.deepEqual(
        Object.keys(left.versionFiles).filter((name) => name.startsWith(three)),
        [],
      );
      assert.equal(await linkOf(project), null);

      const again = await published(project, 201);
      assert.notEqual(again.book.id, book);
      assert.equal(again.version.versionNo, 1);
    });
  });
});
