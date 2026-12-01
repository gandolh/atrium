import { mkdirSync } from "node:fs";
import knexFactory, { type Knex } from "knex";
import { DATA_DIR, DB_PATH } from "../config.js";

mkdirSync(DATA_DIR, { recursive: true });

export const knex: Knex = knexFactory({
  client: "better-sqlite3",
  connection: { filename: DB_PATH },
  useNullAsDefault: true,
  pool: {
    min: 1,
    max: 1,
    afterCreate(connection: { pragma(source: string): unknown }, done: (err: Error | null, conn: unknown) => void) {
      try {
        connection.pragma("journal_mode = WAL");
        connection.pragma("foreign_keys = ON");
        done(null, connection);
      } catch (err) {
        done(err as Error, connection);
      }
    },
  },
  acquireConnectionTimeout: 120_000,
});

export async function closeDatabase(): Promise<void> {
  await knex.destroy();
}
