import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { THUMBNAILS_DIR } from "../../config.js";
import { coverOwnerId, coverPathFor, filePathFor } from "../../lib/paths.js";
import { extractMeta } from "./extract.service.js";
import { listBooks, listBooksNeedingMetadata, updateBookMetadata } from "../../db/library-store.js";

export async function backfillLibraryMetadata(log: FastifyBaseLogger): Promise<void> {
  const pending = await listBooksNeedingMetadata();
  if (pending.length === 0) return;
  log.info({ count: pending.length }, "library metadata backfill: starting");

  let updated = 0;
  for (const row of pending) {
    try {
      const filePath = filePathFor(row.id, row.format);
      const bytes = await readFile(filePath);
      const meta = await extractMeta(bytes, row.format, filePath);
      await updateBookMetadata(row.id, {
        series: meta.series,
        seriesIndex: meta.seriesIndex,
        subjects: meta.subjects,
        author: meta.author,
      });
      updated += 1;
    } catch (err) {
      log.warn({ err, id: row.id }, "library metadata backfill: file unreadable, storing empty");
      await updateBookMetadata(row.id, {
        series: null,
        seriesIndex: null,
        subjects: [],
        author: null,
      });
    }
  }
  log.info({ updated, total: pending.length }, "library metadata backfill: done");
}

const THUMBNAIL_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;

export interface OrphanThumbnailSweepOverrides {
  listRows?: () => Promise<Array<{ id: string; converted_from: string | null }>>;
}

export async function sweepOrphanThumbnails(
  log: FastifyBaseLogger,
  overrides: OrphanThumbnailSweepOverrides = {},
): Promise<number> {
  const listRows = overrides.listRows ?? (() => listBooks("recent"));

  let rows: Array<{ id: string; converted_from: string | null }>;
  try {
    rows = await listRows();
  } catch (err) {
    log.error({ err }, "orphan thumbnail sweep: book query failed, deleted 0");
    return 0;
  }

  const keep = new Set<string>();
  for (const row of rows) {
    keep.add(coverPathFor(coverOwnerId({ id: row.id, converted_from: row.converted_from })));
  }

  if (keep.size === 0) {
    log.warn({ rows: rows.length, deleted: 0 }, "orphan thumbnail sweep: empty keep-set, refusing to sweep, deleted 0");
    return 0;
  }

  let entries;
  try {
    entries = await readdir(THUMBNAILS_DIR, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      log.info({ deleted: 0 }, "orphan thumbnail sweep: no thumbnail directory yet, deleted 0");
      return 0;
    }
    log.error({ err }, "orphan thumbnail sweep: directory read failed, deleted 0");
    return 0;
  }

  let deleted = 0;
  let foreign = 0;
  let failed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(THUMBNAILS_DIR, entry.name);
    if (keep.has(path)) continue;
    if (!THUMBNAIL_FILENAME.test(entry.name)) {
      foreign += 1;
      log.info({ file: entry.name }, "orphan thumbnail sweep: not a <id>.jpg name, leaving it alone");
      continue;
    }
    try {
      await rm(path, { force: true });
      deleted += 1;
      log.info({ file: entry.name }, "orphan thumbnail sweep: deleted orphan thumbnail");
    } catch (err) {
      failed += 1;
      log.warn({ err, file: entry.name }, "orphan thumbnail sweep: could not delete");
    }
  }

  log.info({ deleted, kept: keep.size, foreign, failed, scanned: entries.length }, "orphan thumbnail sweep: done");
  return deleted;
}
