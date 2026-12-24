import type { Knex } from "knex";

/**
 * Which page turn of which browser a reading place is from.
 *
 * A browser makes an id once and counts the pages it turns. `device` and `turn` are what the place's last write
 * carried, and `upsertProfileProgress` orders the writes of one browser by them: on a slow network the write of the
 * later page can arrive first. Both are empty for a row from before, and for a write that carries neither. No row is
 * changed.
 *
 * Runs in its own transaction: the migrator has transactions disabled for the baseline's sake (`bootstrap.ts`).
 */
export async function up(knex: Knex): Promise<void> {
  await knex.transaction(async (trx) => {
    await trx.schema.alterTable("reading_progress", (table) => {
      table.text("device");
      table.integer("turn");
    });
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.transaction(async (trx) => {
    await trx.schema.alterTable("reading_progress", (table) => {
      table.dropColumn("turn");
      table.dropColumn("device");
    });
  });
}
