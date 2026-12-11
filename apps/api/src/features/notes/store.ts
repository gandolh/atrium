import { knex } from "../../db/knex.js";

export interface NoteRow {
  id: string;
  profile_id: string;
  title: string;
  data: string;
  created_at: string;
  updated_at: string;
  folder_id: string | null;
}

export type NoteSummaryRow = Pick<NoteRow, "id" | "title" | "updated_at" | "folder_id"> & {
  page_count: number;
};

export async function listNotes(profileId: string): Promise<NoteSummaryRow[]> {
  return (await knex("notes")
    .select("id", "title", "updated_at", "folder_id")
    .select(
      knex.raw(
        "CASE WHEN json_valid(data) AND json_type(data) = 'array' THEN json_array_length(data) ELSE 0 END AS page_count",
      ),
    )
    .where({ profile_id: profileId })
    .orderBy("updated_at", "desc")) as NoteSummaryRow[];
}

export async function countNotes(profileId: string): Promise<number> {
  const [row]: { n: number }[] = await knex("notes").where({ profile_id: profileId }).count({ n: "*" });
  return Number(row?.n ?? 0);
}

export async function getNote(profileId: string, id: string): Promise<NoteRow | undefined> {
  return (await knex("notes").where({ id, profile_id: profileId }).first()) as NoteRow | undefined;
}

export async function insertNote(row: NoteRow): Promise<void> {
  await knex("notes").insert(row);
}

export async function updateNote(
  profileId: string,
  id: string,
  fields: { title?: string; data?: string },
  now: string,
): Promise<boolean> {
  const changed = await knex("notes")
    .where({ id, profile_id: profileId })
    .update({
      title: knex.raw("COALESCE(?, title)", [fields.title ?? null]),
      data: knex.raw("COALESCE(?, data)", [fields.data ?? null]),
      updated_at: now,
    });
  return changed > 0;
}

export async function deleteNote(profileId: string, id: string): Promise<boolean> {
  const changed = await knex("notes").where({ id, profile_id: profileId }).delete();
  return changed > 0;
}

export async function setNoteFolder(profileId: string, id: string, folderId: string | null): Promise<boolean> {
  const changed = await knex("notes").where({ id, profile_id: profileId }).update({ folder_id: folderId });
  return changed > 0;
}
