import { knex } from "./knex.js";

export interface ProfileSelectionRow {
  subject: string;
  sid: string;
  profile_id: string;
  updated_at: string;
}

export async function getSelectedProfileId(subject: string, sid: string): Promise<string | undefined> {
  const row = (await knex("profile_selections").where({ subject, sid }).first()) as ProfileSelectionRow | undefined;
  return row?.profile_id;
}

export async function setSelectedProfile(subject: string, sid: string, profileId: string): Promise<void> {
  await knex("profile_selections")
    .insert({
      subject,
      sid,
      profile_id: profileId,
      updated_at: new Date().toISOString(),
    })
    .onConflict(["subject", "sid"])
    .merge(["profile_id", "updated_at"]);
}
