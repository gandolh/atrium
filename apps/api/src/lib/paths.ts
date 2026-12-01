import { join } from "node:path";
import type { FileType } from "@ebook-reader/shared";
import { DOCUMENT_VERSIONS_DIR, LATEX_PROJECTS_DIR, LIBRARY_FILES_DIR, THUMBNAILS_DIR } from "../config.js";

export function filePathFor(id: string, format: FileType): string {
  return join(LIBRARY_FILES_DIR, `${id}.${format}`);
}

export function coverPathFor(coverOwnerId: string): string {
  return join(THUMBNAILS_DIR, `${coverOwnerId}.jpg`);
}

export function coverOwnerId(row: { id: string; converted_from: string | null }): string {
  return row.converted_from ?? row.id;
}

function assertUuid(id: string, what: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error(`${what} is not a UUID: ${JSON.stringify(id)}`);
  }
}

export function projectDirFor(projectId: string): string {
  assertUuid(projectId, "project id");
  return join(LATEX_PROJECTS_DIR, projectId);
}

export function versionPdfPathFor(versionId: string): string {
  assertUuid(versionId, "version id");
  return join(DOCUMENT_VERSIONS_DIR, `${versionId}.pdf`);
}

export function versionZipPathFor(versionId: string): string {
  assertUuid(versionId, "version id");
  return join(DOCUMENT_VERSIONS_DIR, `${versionId}.zip`);
}
