import { preferencesSchema, type Preferences, type Profile } from "@ebook-reader/shared";
import type { ProfileRow } from "../../db/profiles-store.js";

export function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    isDefault: row.is_default === 1,
  };
}

export function storedPreferences(raw: string | null): Preferences {
  if (!raw) return {};
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return {};
  }
  const parsed = preferencesSchema.safeParse(decoded);
  return parsed.success ? parsed.data : {};
}
