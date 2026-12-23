import {
  preferencesSchema,
  profileListSchema,
  profileSchema,
  type CreateProfileRequest,
  type Preferences,
  type Profile,
  type UpdateProfileRequest,
} from "@ebook-reader/shared";

import { apiFetch } from "./api-client";

export async function fetchProfiles(): Promise<Profile[]> {
  const res = await apiFetch("/profiles", undefined, { goesFirst: true });
  return profileListSchema.parse(await res.json());
}

export async function createProfile(body: CreateProfileRequest): Promise<Profile> {
  const res = await apiFetch("/profiles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return profileSchema.parse(await res.json());
}

export async function updateProfile(id: string, fields: UpdateProfileRequest): Promise<Profile> {
  const res = await apiFetch(`/profiles/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  return profileSchema.parse(await res.json());
}

export async function deleteProfile(id: string, options?: { reassign?: boolean }): Promise<void> {
  const query = options?.reassign ? "?reassign=1" : "";
  await apiFetch(`/profiles/${id}${query}`, { method: "DELETE" });
}

export async function activateProfile(id: string): Promise<Profile> {
  const res = await apiFetch(`/profiles/${id}/activate`, { method: "POST" }, { goesFirst: true });
  return profileSchema.parse(await res.json());
}

export async function fetchPreferences(id: string): Promise<Preferences> {
  const res = await apiFetch(`/profiles/${id}/preferences`);
  return preferencesSchema.parse(await res.json());
}

export async function updatePreferences(id: string, patch: Preferences): Promise<Preferences> {
  const res = await apiFetch(`/profiles/${id}/preferences`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return preferencesSchema.parse(await res.json());
}
