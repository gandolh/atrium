import type { Knex } from "knex";
import { createAccounts, createSqliteStore, type Accounts, type SqliteHandle } from "../../vendor/ward/ward-auth.js";
import { knex } from "./knex.js";

export async function openAccounts(db: Knex = knex): Promise<Accounts> {
  const client = db.client as {
    acquireConnection(): Promise<SqliteHandle>;
    releaseConnection(connection: SqliteHandle): Promise<void>;
  };
  const connection = await client.acquireConnection();
  try {
    return createAccounts({ store: createSqliteStore(connection) });
  } finally {
    await client.releaseConnection(connection);
  }
}
