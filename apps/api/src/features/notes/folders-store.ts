import type { Knex } from "knex";
import { knex } from "../../db/knex.js";
import { present } from "../../lib/present.js";

export interface NoteFolderRow {
  id: string;
  profile_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
}

const MAX_FOLDER_DEPTH = 64;

export async function listNoteFolders(profileId: string): Promise<NoteFolderRow[]> {
  return (await knex("note_folders")
    .where({ profile_id: profileId })
    .orderByRaw("name COLLATE NOCASE")) as NoteFolderRow[];
}

export async function getNoteFolder(profileId: string, id: string): Promise<NoteFolderRow | undefined> {
  return (await knex("note_folders").where({ id, profile_id: profileId }).first()) as NoteFolderRow | undefined;
}

export async function insertNoteFolder(row: NoteFolderRow): Promise<void> {
  await knex("note_folders").insert(row);
}

async function folderOn(
  db: Knex | Knex.Transaction,
  profileId: string,
  id: string,
): Promise<NoteFolderRow | undefined> {
  return (await db("note_folders").where({ id, profile_id: profileId }).first()) as NoteFolderRow | undefined;
}

async function wouldCycle(
  trx: Knex.Transaction,
  profileId: string,
  folderId: string,
  parentId: string | null,
): Promise<boolean> {
  let cursor = parentId;
  for (let depth = 0; cursor !== null && depth < MAX_FOLDER_DEPTH; depth += 1) {
    if (cursor === folderId) return true;
    cursor = (await folderOn(trx, profileId, cursor))?.parent_id ?? null;
  }
  return cursor !== null;
}

export type UpdateNoteFolderResult =
  { ok: true; folder: NoteFolderRow } | { ok: false; reason: "NOT_FOUND" } | { ok: false; reason: "CYCLE" };

export async function updateNoteFolder(
  profileId: string,
  id: string,
  fields: { name?: string; parentId?: string | null },
): Promise<UpdateNoteFolderResult> {
  return knex.transaction(async (trx): Promise<UpdateNoteFolderResult> => {
    if (!(await folderOn(trx, profileId, id))) return { ok: false, reason: "NOT_FOUND" };

    const { name, parentId } = fields;
    if (parentId !== undefined && parentId !== null) {
      if (!(await folderOn(trx, profileId, parentId))) return { ok: false, reason: "NOT_FOUND" };
      if (await wouldCycle(trx, profileId, id, parentId)) return { ok: false, reason: "CYCLE" };
    }

    const changes: Partial<Pick<NoteFolderRow, "name" | "parent_id">> = {};
    if (name !== undefined) changes.name = name;
    if (parentId !== undefined) changes.parent_id = parentId;
    if (Object.keys(changes).length > 0) {
      await trx("note_folders").where({ id, profile_id: profileId }).update(changes);
    }
    return { ok: true, folder: present(await folderOn(trx, profileId, id), "the folder just written") };
  });
}

export async function deleteNoteFolder(profileId: string, id: string): Promise<boolean> {
  return knex.transaction(async (trx): Promise<boolean> => {
    if (!(await folderOn(trx, profileId, id))) return false;
    const rows = (await trx("note_folders").where({ profile_id: profileId }).select("id", "parent_id")) as Pick<
      NoteFolderRow,
      "id" | "parent_id"
    >[];
    const children = new Map<string, string[]>();
    for (const row of rows) {
      if (row.parent_id === null) continue;
      children.set(row.parent_id, [...(children.get(row.parent_id) ?? []), row.id]);
    }
    const subtree = [id];
    for (let i = 0; i < subtree.length; i += 1) subtree.push(...(children.get(subtree[i] as string) ?? []));

    // Notes first: `notes.folder_id` is ON DELETE SET NULL, so deleting the folders first would move the notes to the root.
    await trx("notes").where({ profile_id: profileId }).whereIn("folder_id", subtree).delete();
    await trx("note_folders").where({ profile_id: profileId }).whereIn("id", subtree).delete();
    return true;
  });
}

export async function reassignNotes(fromProfileId: string, toProfileId: string): Promise<number> {
  return knex.transaction(async (trx): Promise<number> => {
    await trx("note_folders").where({ profile_id: fromProfileId }).update({ profile_id: toProfileId });
    const moved = await trx("notes").where({ profile_id: fromProfileId }).update({ profile_id: toProfileId });
    return moved;
  });
}
