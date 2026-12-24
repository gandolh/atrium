import { ApiError } from "../lib/api-client";

interface ProfileErrorBody {
  error?: string;
  limit?: number;
  noteCount?: number;
  projectCount?: number;
}

function bodyOf(err: unknown): ProfileErrorBody | undefined {
  if (err instanceof ApiError && err.body && typeof err.body === "object") {
    return err.body;
  }
  return undefined;
}

export function keptWorkFrom(err: unknown): { noteCount: number; projectCount: number } | null {
  const body = bodyOf(err);
  if (body?.error !== "PROFILE_HAS_NOTES") return null;
  return { noteCount: body.noteCount ?? 0, projectCount: body.projectCount ?? 0 };
}

export function profileErrorMessage(err: unknown, fallback: string): string {
  const body = bodyOf(err);
  switch (body?.error) {
    case "NAME_TAKEN":
      return "That name is already used in this account.";
    case "PROFILE_LIMIT":
      return `An account can hold up to ${body.limit ?? "five"} profiles.`;
    case "LAST_PROFILE":
      return "The last profile in an account can't be deleted.";
    case "DEFAULT_PROFILE":
      return "The default profile can't be deleted. Rename or recolour it instead.";
    case "INVALID_REQUEST":
      return "Names must be 1 to 24 characters.";
    default:
      return fallback;
  }
}
