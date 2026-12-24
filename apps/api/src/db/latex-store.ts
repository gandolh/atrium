import type { CompileStatus } from "@ebook-reader/shared";
import type { Knex } from "knex";
import { knex } from "./knex.js";

export interface LatexProjectRow {
  id: string;
  profile_id: string;
  title: string;
  entrypoint: string;
  compile_status: CompileStatus;
  published_book_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersionRow {
  id: string;
  book_id: string;
  version_no: number;
  published_at: string;
}

export async function listLatexProjects(profileId: string): Promise<LatexProjectRow[]> {
  return (await knex("latex_projects")
    .where({ profile_id: profileId })
    .orderBy("updated_at", "desc")) as LatexProjectRow[];
}

export async function countLatexProjects(trx: Knex.Transaction, profileId: string): Promise<number> {
  const [row] = await trx("latex_projects").where({ profile_id: profileId }).count({ n: "*" });
  return Number(row?.n ?? 0);
}

export async function reassignLatexProjects(trx: Knex.Transaction, fromId: string, toId: string): Promise<void> {
  await trx("latex_projects").where({ profile_id: fromId }).update({ profile_id: toId });
}

export async function getLatexProject(profileId: string, id: string): Promise<LatexProjectRow | undefined> {
  return (await knex("latex_projects").where({ id, profile_id: profileId }).first()) as LatexProjectRow | undefined;
}

export async function insertLatexProject(row: LatexProjectRow): Promise<void> {
  await knex("latex_projects").insert(row);
}

export async function updateLatexProject(
  profileId: string,
  id: string,
  fields: { title?: string; entrypoint?: string },
  now: string,
): Promise<boolean> {
  const changed = await knex("latex_projects")
    .where({ id, profile_id: profileId })
    .update({
      title: knex.raw("COALESCE(?, title)", [fields.title ?? null]),
      entrypoint: knex.raw("COALESCE(?, entrypoint)", [fields.entrypoint ?? null]),
      updated_at: now,
    });
  return changed > 0;
}

export async function touchLatexProject(id: string, now: string): Promise<void> {
  await knex("latex_projects").where({ id }).update({ updated_at: now });
}

export async function setLatexCompileStatus(id: string, status: CompileStatus): Promise<boolean> {
  const changed = await knex("latex_projects").where({ id }).update({ compile_status: status });
  return changed > 0;
}

export async function setLatexPublishedBook(id: string, bookId: string | null, db: Knex = knex): Promise<boolean> {
  const changed = await db("latex_projects")
    .where({ id })
    .andWhere((builder) => {
      builder.whereNull("published_book_id");
      if (bookId !== null) builder.orWhere({ published_book_id: bookId });
      else builder.orWhereRaw("1 = 1");
    })
    .update({ published_book_id: bookId });
  return changed > 0;
}

export async function deleteLatexProject(profileId: string, id: string): Promise<boolean> {
  const changed = await knex("latex_projects").where({ id, profile_id: profileId }).delete();
  return changed > 0;
}

export async function getRunningLatexCompile(subject: string): Promise<LatexProjectRow | undefined> {
  return (await knex({ lp: "latex_projects" })
    .join({ p: "profiles" }, "p.id", "lp.profile_id")
    .select("lp.*")
    .where("p.subject", subject)
    .andWhere("lp.compile_status", "running")
    .orderBy("lp.updated_at", "asc")
    .first()) as LatexProjectRow | undefined;
}

export async function listDocumentVersions(bookId: string): Promise<DocumentVersionRow[]> {
  return (await knex("document_versions")
    .where({ book_id: bookId })
    .orderBy("version_no", "desc")) as DocumentVersionRow[];
}

export async function getDocumentVersion(id: string, db: Knex = knex): Promise<DocumentVersionRow | undefined> {
  return (await db("document_versions").where({ id }).first()) as DocumentVersionRow | undefined;
}

export async function getLatestDocumentVersion(
  bookId: string,
  db: Knex = knex,
): Promise<DocumentVersionRow | undefined> {
  return (await db("document_versions").where({ book_id: bookId }).orderBy("version_no", "desc").first()) as
    DocumentVersionRow | undefined;
}

export async function countOtherDocumentVersions(bookId: string, id: string, db: Knex = knex): Promise<number> {
  const [row] = await db("document_versions").where({ book_id: bookId }).whereNot({ id }).count({ n: "*" });
  return Number(row?.n ?? 0);
}

export async function appendDocumentVersion(
  id: string,
  bookId: string,
  now: string,
  db: Knex = knex,
): Promise<DocumentVersionRow> {
  await db.raw(
    `INSERT INTO document_versions (id, book_id, version_no, published_at)
     SELECT ?, ?, COALESCE(MAX(version_no), 0) + 1, ?
       FROM document_versions WHERE book_id = ?`,
    [id, bookId, now, bookId],
  );
  return (await getDocumentVersion(id, db)) as DocumentVersionRow;
}

export async function deleteDocumentVersion(id: string, db: Knex = knex): Promise<boolean> {
  const changed = await db("document_versions").where({ id }).delete();
  return changed > 0;
}
