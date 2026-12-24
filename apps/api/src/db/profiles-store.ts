import type { ProfileColor } from "@ebook-reader/shared";
import { knex } from "./knex.js";
import { countLatexProjects, reassignLatexProjects } from "./latex-store.js";

export interface ProfileRow {
  id: string;
  subject: string;
  name: string;
  color: ProfileColor;
  is_default: number;
  preferences: string | null;
  created_at: string;
}

export interface ProfileProgressRow {
  book_id: string;
  progress: number;
  locator: string | null;
  updated_at: string;
  version_id: string | null;
}

const PROGRESS_COLUMNS = ["book_id", "progress", "locator", "updated_at", "version_id"] as const;

export async function listProfiles(subject: string): Promise<ProfileRow[]> {
  return (await knex("profiles")
    .where({ subject })
    .orderBy([
      { column: "is_default", order: "desc" },
      { column: "created_at", order: "asc" },
    ])) as ProfileRow[];
}

export async function getProfile(id: string): Promise<ProfileRow | undefined> {
  return (await knex("profiles").where({ id }).first()) as ProfileRow | undefined;
}

export async function getDefaultProfile(subject: string): Promise<ProfileRow | undefined> {
  return (await knex("profiles").where({ subject, is_default: 1 }).first()) as ProfileRow | undefined;
}

export async function countProfiles(subject: string): Promise<number> {
  const [row] = await knex("profiles").where({ subject }).count({ n: "*" });
  return Number(row?.n ?? 0);
}

export async function createProfile(row: ProfileRow): Promise<void> {
  await knex("profiles").insert(row);
}

export async function updateProfile(id: string, fields: { name?: string; color?: ProfileColor }): Promise<boolean> {
  const changed = await knex("profiles")
    .where({ id })
    .update({
      name: knex.raw("COALESCE(?, name)", [fields.name ?? null]),
      color: knex.raw("COALESCE(?, color)", [fields.color ?? null]),
    });
  return changed > 0;
}

export interface ProfileWork {
  noteCount: number;
  projectCount: number;
}

export async function deleteProfile(
  id: string,
  { heirId, reassign }: { heirId: string; reassign: boolean },
): Promise<{ deleted: true } | ({ deleted: false } & ProfileWork)> {
  return knex.transaction(async (trx) => {
    const [notes] = await trx("notes").where({ profile_id: id }).count({ n: "*" });
    const noteCount = Number(notes?.n ?? 0);
    const projectCount = await countLatexProjects(trx, id);
    if (!reassign && noteCount + projectCount > 0) return { deleted: false, noteCount, projectCount };

    if (noteCount > 0) {
      await trx("note_folders").where({ profile_id: id }).update({ profile_id: heirId });
      await trx("notes").where({ profile_id: id }).update({ profile_id: heirId });
    }
    await reassignLatexProjects(trx, id, heirId);
    await trx("note_folders").where({ profile_id: id }).delete();
    await trx("profiles").where({ id }).delete();
    return { deleted: true };
  });
}

export async function updateProfilePreferences(
  id: string,
  merge: (stored: string | null) => string,
): Promise<string | undefined> {
  return knex.transaction(async (trx) => {
    const row = (await trx("profiles").select("preferences").where({ id }).first()) as
      { preferences: string | null } | undefined;
    if (row === undefined) return undefined;
    const next = merge(row.preferences);
    await trx("profiles").where({ id }).update({ preferences: next });
    return next;
  });
}

export async function listProfileProgress(profileId: string): Promise<ProfileProgressRow[]> {
  return (await knex("reading_progress")
    .select(...PROGRESS_COLUMNS)
    .where({ profile_id: profileId })) as ProfileProgressRow[];
}

export async function getProfileProgress(profileId: string, bookId: string): Promise<ProfileProgressRow | undefined> {
  return (await knex("reading_progress")
    .select(...PROGRESS_COLUMNS)
    .where({ profile_id: profileId, book_id: bookId })
    .first()) as ProfileProgressRow | undefined;
}

export async function resetProgressOnVersion(bookId: string, versionId: string): Promise<number> {
  return knex("reading_progress")
    .where({ book_id: bookId, version_id: versionId })
    .update({ version_id: null, locator: null, progress: 0 });
}

export async function upsertProfileProgress(
  profileId: string,
  bookId: string,
  progress: number,
  locator: string | null,
  readAt: string,
  versionId: string | null = null,
  { unlessReadSince = false } = {},
): Promise<void> {
  const place = knex("reading_progress")
    .insert({
      profile_id: profileId,
      book_id: bookId,
      progress,
      locator,
      updated_at: readAt,
      version_id: versionId,
    })
    .onConflict(["profile_id", "book_id"])
    .merge({
      progress: knex.raw("excluded.progress"),
      locator: knex.raw("COALESCE(excluded.locator, reading_progress.locator)"),
      updated_at: knex.raw("excluded.updated_at"),
      version_id: knex.raw("COALESCE(excluded.version_id, reading_progress.version_id)"),
    });
  await (unlessReadSince ? place.where("reading_progress.updated_at", "<=", readAt) : place);
}
