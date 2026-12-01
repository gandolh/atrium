import { apiUrl } from "../lib/api-client";

export function mediaFileUrl(id: string): string {
  return apiUrl(`/library/${id}/file`).toString();
}
