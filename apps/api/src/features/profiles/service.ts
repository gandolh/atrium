import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { MAX_PROFILES_PER_ACCOUNT, type Preferences, type ProfileColor } from "@ebook-reader/shared";
import { projectDirFor } from "../../lib/paths.js";
import { isForeignKeyViolation, isUniqueViolation } from "../../db/errors.js";
import { setSelectedProfile } from "../../db/profile-selection-store.js";
import { cancelAndSettleLatexCompile } from "../latex/index.js";
import { listLatexProjects } from "../../db/latex-store.js";
import { removeProjectTree } from "../latex/index.js";
import { countProfileNotes, reassignProfileNotes } from "../notes/index.js";
import { storedPreferences } from "./mapper.js";
import {
  countProfiles,
  createProfile,
  deleteProfile,
  getDefaultProfile,
  listProfiles,
  updateProfilePreferences,
  updateProfile,
  type ProfileRow,
} from "../../db/profiles-store.js";
import { present } from "../../lib/present.js";

export type CreateProfileResult =
  | { ok: true; profile: ProfileRow }
  | { ok: false; reason: "LIMIT"; limit: number }
  | { ok: false; reason: "NAME_TAKEN" };

export type UpdateProfileResult = { ok: true; profile: ProfileRow } | { ok: false; reason: "NAME_TAKEN" };

export type DeleteProfileResult =
  | { ok: true }
  | { ok: false; reason: "LAST_PROFILE" }
  | { ok: false; reason: "DEFAULT_PROFILE" }
  | { ok: false; reason: "HAS_NOTES"; noteCount: number };

export async function listAccountProfiles(subject: string): Promise<ProfileRow[]> {
  return listProfiles(subject);
}

export async function createAccountProfile(
  subject: string,
  fields: { name: string; color: ProfileColor },
): Promise<CreateProfileResult> {
  if ((await countProfiles(subject)) >= MAX_PROFILES_PER_ACCOUNT) {
    return { ok: false, reason: "LIMIT", limit: MAX_PROFILES_PER_ACCOUNT };
  }

  const row: ProfileRow = {
    id: randomUUID(),
    subject,
    name: fields.name,
    color: fields.color,
    is_default: 0,
    preferences: null,
    created_at: new Date().toISOString(),
  };
  try {
    await createProfile(row);
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: "NAME_TAKEN" };
    throw err;
  }
  return { ok: true, profile: row };
}

export async function renameAccountProfile(
  profile: ProfileRow,
  fields: { name?: string; color?: ProfileColor },
): Promise<UpdateProfileResult> {
  try {
    await updateProfile(profile.id, fields);
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: "NAME_TAKEN" };
    throw err;
  }
  return {
    ok: true,
    profile: { ...profile, name: fields.name ?? profile.name, color: fields.color ?? profile.color },
  };
}

export async function deleteAccountProfile(
  profile: ProfileRow,
  options: {
    subject: string;
    reassign: boolean;
    sid?: string;
    isActiveProfile: boolean;
    log: FastifyBaseLogger;
  },
): Promise<DeleteProfileResult> {
  if ((await countProfiles(options.subject)) <= 1) return { ok: false, reason: "LAST_PROFILE" };
  if (profile.is_default === 1) return { ok: false, reason: "DEFAULT_PROFILE" };

  const noteCount = await countProfileNotes(profile.id);
  if (noteCount > 0 && !options.reassign) {
    return { ok: false, reason: "HAS_NOTES", noteCount };
  }

  const fallback = present(await getDefaultProfile(options.subject), "the default profile");
  if (noteCount > 0) await reassignProfileNotes(profile.id, fallback.id);

  const projects = await listLatexProjects(profile.id);
  for (const project of projects) {
    await cancelAndSettleLatexCompile(project.id);
  }

  try {
    await deleteProfile(profile.id);
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      return { ok: false, reason: "HAS_NOTES", noteCount: await countProfileNotes(profile.id) };
    }
    throw err;
  }

  if (options.sid && options.isActiveProfile) {
    await setSelectedProfile(options.subject, options.sid, fallback.id);
  }

  for (const project of projects) {
    await removeProjectTree(projectDirFor(project.id), options.log);
  }
  return { ok: true };
}

export async function activateProfile(subject: string, sid: string, profile: ProfileRow): Promise<void> {
  await setSelectedProfile(subject, sid, profile.id);
}

export function readPreferences(profile: ProfileRow): Preferences {
  return storedPreferences(profile.preferences);
}

export async function writePreferences(profile: ProfileRow, patch: Preferences): Promise<Preferences> {
  let merged: Preferences = { ...storedPreferences(profile.preferences), ...patch };
  await updateProfilePreferences(profile.id, (stored) => {
    merged = { ...storedPreferences(stored), ...patch };
    return JSON.stringify(merged);
  });
  return merged;
}
