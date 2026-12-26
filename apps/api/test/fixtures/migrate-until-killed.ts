import type { Knex } from "knex";
import { initDatabase } from "../../src/db/bootstrap.js";
import { closeDatabase } from "../../src/db/knex.js";
import { migrationSource } from "../../src/db/migrations/index.js";

/**
 * Opens the database as the server does, with one migration more than it has. With "kill" the process ends itself the
 * moment that migration's transaction is in, which is before Knex records it.
 */
const kill = process.argv[2] === "kill";
const migrations = await migrationSource.getMigrations([]);

migrationSource.getMigrations = async () => [
  ...migrations,
  {
    name: "20990101000000-killed",
    async up(knex: Knex): Promise<void> {
      await knex.transaction(async (trx) => {
        if (!(await trx.schema.hasColumn("books", "from_the_killed_upgrade"))) {
          await trx.schema.alterTable("books", (table) => {
            table.text("from_the_killed_upgrade");
          });
        }
      });
      if (kill) process.kill(process.pid, "SIGKILL");
    },
    async down(): Promise<void> {},
  },
];

const { freedMigrationLock } = await initDatabase();
await closeDatabase();
process.stdout.write(JSON.stringify({ freedMigrationLock }));
