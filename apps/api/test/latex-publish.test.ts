import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync } from "node:fs";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join } from "node:path";
import AdmZip from "adm-zip";
import { DOCUMENT_VERSIONS_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../src/config.js";
import { knex } from "../src/db/knex.js";
import { buildTestApp, type LogLine, type TestApp } from "./harness.js";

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

type State = Awaited<ReturnType<typeof state>>;
const filesOf = ({ versionFiles, libraryFiles, covers }: State) => ({ versionFiles, libraryFiles, covers });

/** The paths of the files that are there after and weren't before. */
const newFiles = (before: State, after: State): string[] =>
  (
    [
      [DOCUMENT_VERSIONS_DIR, "versionFiles"],
      [LIBRARY_FILES_DIR, "libraryFiles"],
      [THUMBNAILS_DIR, "covers"],
    ] as const
  ).flatMap(([dir, folder]) =>
    Object.keys(after[folder])
      .filter((name) => !(name in before[folder]))
      .map((name) => join(dir, name)),
  );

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

/** Runs before each call of one of Node's file functions, and may hold it back or fail it, until the block is taken off. */
const onEachCall = (name: "rm" | "writeFile", look: (path: string) => unknown): Undo => {
  const real = fsPromises[name] as (path: string, ...rest: unknown[]) => Promise<void>;
  const patch = (value: unknown) => {
    Object.assign(fsPromises, { [name]: value });
    syncBuiltinESMExports();
  };
  patch(async (path: string, ...rest: unknown[]) => {
    await look(String(path));
    return real(path, ...rest);
  });
  return () => patch(real);
};

/** The first call that fits throws, and the ones after it work. Taking the block off fails when no call fitted. */
const failsOnce =
  (name: "rm" | "writeFile", fits: (path: string) => boolean): Arm =>
  () => {
    let failed = false;
    const disarm = onEachCall(name, (path) => {
      if (failed || !fits(path)) return;
      failed = true;
      throw new Error(`forced ${name}`);
    });
    return () => {
      disarm();
      assert.ok(failed, `no ${name} fitted, so some other step failed`);
    };
  };

/** Both blocks are taken off, also when taking off the second one fails. */
const both =
  (first: Arm, second: Arm): Arm =>
  async () => {
    const disarmFirst = await first();
    const disarmSecond = await second();
    return async () => {
      try {
        await disarmSecond();
      } finally {
        await disarmFirst();
      }
    };
  };

const isVersionPdf = (path: string) => dirname(path) === DOCUMENT_VERSIONS_DIR && path.endsWith(".pdf");
const isArchive = (path: string) => dirname(path) === DOCUMENT_VERSIONS_DIR && path.endsWith(".zip");
const isLibraryFile = (path: string) => dirname(path) === LIBRARY_FILES_DIR && /\.pdf(\.tmp)?$/.test(path);
const isCover = (path: string) => dirname(path) === THUMBNAILS_DIR;

/** The archive's write fails after the PDF's, just before it, succeeded. */
const archiveCannotBeWritten = failsOnce(
  "writeFile",
  (path) => isArchive(path) && existsSync(path.replace(/zip$/, "pdf")),
);

/** Something else happens, and is finished, after a save read its project and before it writes the version's archive. */
const meanwhile =
  (run: () => PromiseLike<unknown>): Arm =>
  () => {
    let ran = false;
    const disarm = onEachCall("writeFile", async (path) => {
      if (ran || !isArchive(path)) return;
      ran = true;
      await run();
    });
    return () => {
      disarm();
      assert.ok(ran, "the save never came to its archive");
    };
  };

/** Another save of the same project finishes between this one's look at the project and its link to a new book. */
const anotherSaveWins = (project: string, rivalBook: string): Arm =>
  meanwhile(() => knex("latex_projects").where({ id: project }).update({ published_book_id: rivalBook }));

/** Every statement after the save's transaction fails. */
const databaseGoesAwayAfterTheCommit: Arm = () => {
  let committed = false;
  const look = ({ sql }: { sql: string }) => {
    if (committed) throw new Error("forced: the database is gone");
    committed = sql.startsWith("COMMIT");
  };
  knex.on("query", look);
  return () => {
    knex.removeListener("query", look);
    assert.ok(committed, "nothing was committed");
  };
};

describe("saving a LaTeX project to the gallery", () => {
  let t: TestApp;
  let cookie: string;
  const logged: LogLine[] = [];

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
  const during = async <T>(arm: Arm, run: () => PromiseLike<T>): Promise<T> => {
    const disarm = await arm();
    logged.length = 0;
    try {
      return await run();
    } finally {
      await disarm();
    }
  };
  const publishWhile = (arm: Arm, project: string) => during(arm, () => publish(project));
  const deleteOne = (book: string, version: string) => inject("DELETE", `/library/${book}/versions/${version}`);
  const readAt = async (book: string, versionId: string) => {
    const place = { progress: 0.5, locator: "3", versionId };
    assert.equal((await inject("PATCH", `/library/${book}/progress`, { payload: place })).statusCode, 200);
  };
  /** What was logged at `warn` or above since the block was put on: the level, the path and the error's own words. */
  const complaints = () =>
    logged.map(({ level, path, err }) => [level, path, err?.message.split(" - ").at(-1)] as const);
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
    t = await buildTestApp({ log: (line) => logged.push(line) });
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
      ["the project's link to the book", refuse("refuse_link", "UPDATE OF published_book_id ON latex_projects")],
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

      const res = await publishWhile(anotherSaveWins(project, rival), project);
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json<{ error: string }>().error, "PUBLISH_RACED");
      assert.deepEqual(await state(), {
        ...before,
        links: before.links.map((link) => (link.id === project ? { id: project, published_book_id: rival } : link)),
      });
    });

    const removals: [what: string, fits: (path: string) => boolean][] = [
      ["the version's PDF", isVersionPdf],
      ["the version's archive", isArchive],
      ["the library file", isLibraryFile],
    ];
    for (const [what, fits] of removals) {
      it(`and can't remove ${what} still removes the rest, logs the path and answers with the first error`, async () => {
        const project = await newProject(`Keeps ${what}`);
        const before = await state();

        const refused = refuse("refuse_link", "UPDATE OF published_book_id ON latex_projects");
        const res = await publishWhile(both(refused, failsOnce("rm", fits)), project);
        assert.equal(res.statusCode, 500, res.body);
        const after = await state();
        const left = newFiles(before, after);
        assert.equal(left.length, 1);
        assert.ok(fits(String(left[0])), left[0]);
        assert.deepEqual({ ...after, ...filesOf(before) }, before);
        assert.deepEqual(complaints(), [
          [50, left[0], "forced rm"],
          [50, undefined, "forced"],
        ]);
      });
    }

    it("at the version's archive and can't remove the PDF answers with the archive's error", async () => {
      const project = await newProject("Keeps its PDF");
      const before = await state();

      const res = await publishWhile(both(archiveCannotBeWritten, failsOnce("rm", isVersionPdf)), project);
      assert.equal(res.statusCode, 500, res.body);
      const after = await state();
      const left = newFiles(before, after);
      assert.deepEqual(left.map(isVersionPdf), [true]);
      assert.deepEqual({ ...after, ...filesOf(before) }, before);
      assert.deepEqual(complaints(), [
        [50, left[0], "forced rm"],
        [50, undefined, "forced writeFile"],
      ]);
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
    const newest = async () => String((await versionsOf(book))[0]?.[0]);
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
      ["the book's size and title", refuse("refuse_book_update", "UPDATE ON books")],
    ];
    for (const [what, arm] of steps) {
      it(`at ${what} leaves the book, its versions and every file as they were, and the next save works`, async () => {
        const { before, after } = await failing(arm);
        assert.deepEqual(after, before);
        assert.ok(libraryPdf(book).equals(versionPdf(await newest())), "the library file is the version before's PDF");
        await nextSaveWorks();
      });
    }

    it("at moving readers off the old version leaves them, the book and every file as they were, and the next save works", async () => {
      const read = await newest();
      await readAt(book, read);

      const { before, after } = await failing(refuse("refuse_place", "UPDATE ON reading_progress"));
      assert.deepEqual(after, before);
      assert.equal(after.places.find((row) => row.book_id === book)?.version_id, read);
      assert.ok(libraryPdf(book).equals(versionPdf(read)), "the library file is the version before's PDF");

      await nextSaveWorks();
      assert.equal((await state()).places.find((row) => row.book_id === book)?.version_id, null);
    });

    const removals: [what: string, fits: (path: string) => boolean][] = [
      ["the version's PDF", isVersionPdf],
      ["the version's archive", isArchive],
    ];
    for (const [what, fits] of removals) {
      it(`and can't remove ${what} still puts the library file back, and answers with the first error`, async () => {
        const refused = refuse("refuse_book_update", "UPDATE ON books");
        const { before, after } = await failing(both(refused, failsOnce("rm", fits)));
        const left = newFiles(before, after);
        assert.deepEqual(left.map(fits), [true]);
        assert.deepEqual({ ...after, versionFiles: before.versionFiles }, before);
        assert.deepEqual(complaints(), [
          [50, left[0], "forced rm"],
          [50, undefined, "forced"],
        ]);
      });
    }

    it("and can't put the library file back still removes the version's files, and answers with the first error", async () => {
      let writes = 0;
      const refused = refuse("refuse_book_update", "UPDATE ON books");
      const putBackFails = failsOnce("writeFile", (path) => isLibraryFile(path) && ++writes === 2);
      const { before, after } = await failing(both(refused, putBackFails));
      assert.deepEqual({ ...after, libraryFiles: before.libraryFiles }, before);
      assert.deepEqual(complaints(), [
        [50, join(LIBRARY_FILES_DIR, `${book}.pdf`), "forced writeFile"],
        [50, undefined, "forced"],
      ]);
      await nextSaveWorks();
    });

    it("because the book was deleted meanwhile leaves no row and no file of it", async () => {
      const gone = await newProject("Deleted while it is saved");
      const before = await state();
      const { book: old } = await published(gone, 201);

      const res = await publishWhile(
        meanwhile(() => inject("DELETE", `/library/${old.id}`)),
        gone,
      );
      assert.equal(res.statusCode, 500, res.body);
      assert.deepEqual(await state(), before);
    });
  });

  describe("a save whose rows are in", () => {
    it("is answered as saved when its cover can't be written", async () => {
      const project = await newProject("No cover");
      const res = await publishWhile(failsOnce("writeFile", isCover), project);
      assert.equal(res.statusCode, 201, res.body);
      const { book } = res.json<Published>();
      assert.equal(await linkOf(project), book.id);
      assert.deepEqual(complaints(), [[40, undefined, "forced writeFile"]]);
    });

    it("is answered as saved when the database can't be read any more", async () => {
      const project = await newProject("Saved and out");
      const first = await published(project, 201);
      await readAt(first.book.id, first.version.id);

      const res = await publishWhile(databaseGoesAwayAfterTheCommit, project);
      assert.equal(res.statusCode, 200, res.body);
      const { book, version } = res.json<Published & { book: { progress: number; locator: string | null } }>();
      assert.deepEqual([book.id, version.versionNo], [first.book.id, 2]);
      assert.deepEqual([book.progress, book.locator], [0, null], "the caller's place is the one after the save");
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

  describe("deleting a version that fails", () => {
    /** A book of its own with this many versions, oldest first, and a reader in the newest. */
    const bookWith = async (title: string, count: number) => {
      const project = await newProject(title);
      const versions: string[] = [];
      let book = "";
      for (let n = 1; n <= count; n += 1) {
        await write(project, `Text ${n}: ${"word ".repeat(n)}`);
        const saved = await published(project, n === 1 ? 201 : 200);
        book = saved.book.id;
        versions.push(saved.version.id);
      }
      await readAt(book, String(versions.at(-1)));
      return { project, book, versions };
    };

    const rows: [what: string, arm: Arm][] = [
      ["the version's row", refuse("refuse_version_delete", "DELETE ON document_versions")],
      ["the places in it", refuse("refuse_place", "UPDATE ON reading_progress")],
    ];
    for (const [what, arm] of rows) {
      it(`at ${what} leaves the version, its files and the places in it, and a second try works`, async () => {
        const { book, versions } = await bookWith(`Stays at ${what}`, 2);
        const [one, two] = versions as [string, string];
        const before = await state();

        assert.equal((await during(arm, () => deleteOne(book, two))).statusCode, 500);
        assert.deepEqual(await state(), before);

        assert.equal((await deleteOne(book, two)).statusCode, 204);
        assert.deepEqual(await versionsOf(book), [[one, 1]]);
      });
    }

    const files: [what: string, fits: (path: string) => boolean][] = [
      ["the PDF", isVersionPdf],
      ["the archive", isArchive],
    ];
    for (const [what, fits] of files) {
      it(`at removing ${what} answers 204, logs the path, removes the other file and moves the library file`, async () => {
        const { book, versions } = await bookWith(`Leaves ${what}`, 2);
        const [one, two] = versions as [string, string];

        const res = await during(failsOnce("rm", fits), () => deleteOne(book, two));
        assert.equal(res.statusCode, 204, res.body);
        assert.equal(res.body, "");
        assert.deepEqual(await versionsOf(book), [[one, 1]]);
        const left = Object.keys((await state()).versionFiles).filter((name) => name.startsWith(two));
        assert.deepEqual(
          left.map((name) => fits(join(DOCUMENT_VERSIONS_DIR, name))),
          [true],
        );
        assert.deepEqual(complaints(), [[40, join(DOCUMENT_VERSIONS_DIR, String(left[0])), "forced rm"]]);
        assert.ok(libraryPdf(book).equals(versionPdf(one)), "the library file is the remaining version's PDF");
      });
    }

    it("at the book of the last version leaves the whole book, and a second try takes it", async () => {
      const before = await state();
      const { project, book, versions } = await bookWith("The last one stays", 1);
      const whole = await state();

      const refused = refuse("refuse_book_delete", "DELETE ON books");
      assert.equal((await during(refused, () => deleteOne(book, String(versions[0])))).statusCode, 500);
      assert.deepEqual(await state(), whole);

      assert.equal((await deleteOne(book, String(versions[0]))).statusCode, 204);
      const links = [...before.links, { id: project, published_book_id: null }];
      assert.deepEqual(await state(), { ...before, links: links.sort((a, b) => (a.id < b.id ? -1 : 1)) });
    });

    it("at a file of the last version leaves no row, and a second try finds no book", async () => {
      const { project, book, versions } = await bookWith("The last file stays", 1);

      const res = await during(failsOnce("rm", isLibraryFile), () => deleteOne(book, String(versions[0])));
      assert.equal(res.statusCode, 500, res.body);
      const { books, versions: rows, places } = await state();
      assert.ok(!books.some((row) => row.id === book));
      assert.ok(![...rows, ...places].some((row) => row.book_id === book));
      assert.equal(await linkOf(project), null);

      const again = await deleteOne(book, String(versions[0]));
      assert.equal(again.statusCode, 404);
      assert.deepEqual(again.json(), { error: "Book not found." });
    });

    it("the last two at the same moment take the book with them", async () => {
      const before = await state();
      const { project, book, versions } = await bookWith("Both at once", 2);

      const answers = await Promise.all(versions.map((version) => deleteOne(book, version)));
      assert.deepEqual(
        answers.map((res) => res.statusCode),
        [204, 204],
      );
      const links = [...before.links, { id: project, published_book_id: null }];
      assert.deepEqual(await state(), { ...before, links: links.sort((a, b) => (a.id < b.id ? -1 : 1)) });
    });

    it("the same one twice at the same moment leaves the other version and its book", async () => {
      const { book, versions } = await bookWith("Twice at once", 2);
      const [one, two] = versions as [string, string];

      const answers = await Promise.all([deleteOne(book, two), deleteOne(book, two)]);
      assert.deepEqual(
        answers.map((res) => res.statusCode),
        [204, 204],
      );
      assert.deepEqual(await versionsOf(book), [[one, 1]]);
      assert.ok(libraryPdf(book).equals(versionPdf(one)));
    });
  });
});
