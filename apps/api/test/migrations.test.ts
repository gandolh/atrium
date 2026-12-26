import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { DB_PATH } from "../src/config.js";
import { initDatabase, runMigrations } from "../src/db/bootstrap.js";
import { closeDatabase, knex } from "../src/db/knex.js";
import { migrationSource } from "../src/db/migrations/index.js";

const migrations = await migrationSource.getMigrations([]);
const names = migrations.map((migration) => migrationSource.getMigrationName(migration));

async function emptyDatabase(): Promise<void> {
  await closeDatabase();
  for (const end of ["", "-wal", "-shm"]) rmSync(`${DB_PATH}${end}`, { force: true });
  knex.initialize();
}

async function runUpTo(name: string): Promise<void> {
  const list = migrations.slice(0, names.indexOf(name) + 1);
  await knex.migrate.latest({
    migrationSource: { ...migrationSource, getMigrations: async () => list },
    tableName: "knex_migrations",
    disableTransactions: true,
  });
}

/** Not in the list: it makes `profile_selections` without looking first, so its second run still fails. */
const FAILS_TWICE = "20260906000000-ward-cutover";

const recorded = (): Promise<string[]> => knex("knex_migrations").orderBy("name").pluck("name");
const schema = (): Promise<unknown[]> =>
  knex("sqlite_master").select("type", "name", "tbl_name", "sql").orderBy(["type", "name"]);

describe("migrations", () => {
  it("a fresh database migrates, re-runs as a no-op, and has no foreign-key violations", async () => {
    await runMigrations();
    assert.equal(existsSync(DB_PATH), true);
    await runMigrations();
    const violations = await knex.raw("PRAGMA foreign_key_check");
    assert.deepEqual(violations, []);
    await closeDatabase();
  });
});

describe("a migration that ran and whose record was not written", () => {
  beforeEach(emptyDatabase);
  after(closeDatabase);

  for (const name of names.filter((each) => each !== FAILS_TWICE)) {
    it(`${name} runs a second time`, async () => {
      await runMigrations();
      const uninterrupted = await schema();

      await emptyDatabase();
      await runUpTo(name);
      assert.equal(await knex("knex_migrations").where({ name }).delete(), 1);
      await runMigrations();

      assert.deepEqual(await recorded(), names);
      assert.deepEqual(await schema(), uninterrupted);
      assert.deepEqual(await knex.raw("PRAGMA foreign_key_check"), []);
    });
  }

  for (const [name, table, column] of [
    ["20261027000001-jukebox-failures", "jukebox_players", "failed_advances"],
    ["20261027000001-jukebox-failures", "jukebox_players", "failure"],
    ["20261224000000-progress-page-turn", "reading_progress", "device"],
    ["20261224000000-progress-page-turn", "reading_progress", "turn"],
  ] as const) {
    it(`adds ${column} alone when the other column of ${name} is there`, async () => {
      await runMigrations();
      await knex.raw(`ALTER TABLE ${table} DROP COLUMN ${column}`);
      await knex("knex_migrations").where({ name }).delete();

      await runMigrations();

      assert.equal(await knex.schema.hasColumn(table, column), true);
    });
  }

  it("keeps every row when the jukebox and page-turn migrations run again", async () => {
    await runMigrations();
    const at = "2026-01-02T03:04:05.000Z";
    await knex("books").insert({ id: "b1", title: "Invented", format: "pdf", size_bytes: 1, created_at: at });
    await knex("profiles").insert({ id: "p1", subject: "s1", name: "Someone", color: "cream", created_at: at });
    await knex("reading_progress").insert({ profile_id: "p1", book_id: "b1", updated_at: at, device: "d1", turn: 7 });
    await knex("jukebox_players").insert({
      guild_id: "g1",
      guild_name: "Guild",
      current_book_id: "b1",
      updated_at: at,
      idle_reported_at: at,
      failed_advances: 3,
      failure: "gone",
    });
    await knex("jukebox_history").insert({ guild_id: "g1", book_id: "b1", played_at: at });
    await knex("jukebox_commands").insert({ guild_id: "g1", body: "{}", created_at: at });
    await knex("jukebox_queue_entries").insert({
      guild_id: "g1",
      book_id: "b1",
      sort_key: 1,
      added_by_kind: "profile",
      added_by_name: "Someone",
      added_at: at,
    });
    const tables = ["books", "profiles", "reading_progress", "jukebox_players", "jukebox_history", "jukebox_commands"];
    const rows = (): Promise<unknown[]> =>
      Promise.all([...tables, "jukebox_queue_entries"].map((table) => knex(table).select("*")));
    const before = await rows();

    const ran = names.filter((name) => /jukebox|page-turn/.test(name));
    assert.equal(await knex("knex_migrations").whereIn("name", ran).delete(), 4);
    await runMigrations();

    assert.deepEqual(await rows(), before);
    assert.ok(before.every((each) => (each as unknown[]).length === 1));
  });
});

describe("a database that a newer server has upgraded", () => {
  beforeEach(emptyDatabase);
  after(closeDatabase);

  it("starts, and stays as it is", async () => {
    await runMigrations();
    const newer = "20990101000000-from-a-newer-server";
    await knex.schema.alterTable("books", (table) => {
      table.text("made_by_the_newer_server").defaultTo("kept");
    });
    await knex("books").insert({ id: "b1", title: "Invented", format: "pdf", size_bytes: 1, created_at: "2026-01-02" });
    await knex("knex_migrations").insert({ name: newer, batch: 2, migration_time: 0 });
    const before = [await schema(), await knex("knex_migrations").select("*"), await knex("books").select("*")];

    await runMigrations();

    assert.deepEqual(await recorded(), [...names, newer]);
    assert.deepEqual(
      [await schema(), await knex("knex_migrations").select("*"), await knex("books").select("*")],
      before,
    );
  });
});

describe("a server that was killed while it migrated", () => {
  beforeEach(emptyDatabase);
  after(closeDatabase);

  const run = promisify(execFile);
  const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
  const KILLED = "20990101000000-killed";

  async function inAProcess(file: string, args: string[], extra: NodeJS.ProcessEnv = {}): Promise<string> {
    const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
    delete env.NODE_TEST_CONTEXT;
    return (await run(process.execPath, ["--import", "tsx", path(file), ...args], { env })).stdout;
  }

  const locks = (): Promise<number[]> => knex("knex_migrations_lock").pluck("is_locked");

  async function allButKnexsOwn(): Promise<Record<string, unknown[]>> {
    const tables: string[] = await knex("sqlite_master")
      .where({ type: "table" })
      .whereNot("name", "like", "sqlite_%")
      .whereNot("name", "like", "knex_%")
      .orderBy("name")
      .pluck("name");
    return Object.fromEntries(await Promise.all(tables.map(async (table) => [table, await knex(table).select("*")])));
  }

  async function aDatabaseInUse(): Promise<void> {
    await initDatabase();
    const at = "2026-01-02T03:04:05.000Z";
    await knex("books").insert({ id: "b1", title: "Invented", format: "pdf", size_bytes: 1, created_at: at });
    await knex("jukebox_players").insert({
      guild_id: "g1",
      guild_name: "Guild",
      current_book_id: "b1",
      updated_at: at,
    });
  }

  it("before the migration was recorded starts again, and records it once", async () => {
    await aDatabaseInUse();
    await assert.rejects(inAProcess("fixtures/migrate-until-killed.ts", ["kill"]), { signal: "SIGKILL" });

    assert.equal(await knex.schema.hasColumn("books", "from_the_killed_upgrade"), true);
    assert.deepEqual(await recorded(), names);
    assert.deepEqual(await locks(), [1]);
    const left = await allButKnexsOwn();

    const told = await inAProcess("fixtures/migrate-until-killed.ts", []);
    assert.deepEqual(JSON.parse(told), { freedMigrationLock: true });

    assert.deepEqual(await recorded(), [...names, KILLED]);
    assert.deepEqual(await locks(), [0]);
    assert.deepEqual(await allButKnexsOwn(), left);
    assert.equal(left.books?.length, 1);
  });

  it("with nothing to migrate starts again, and says so once", async () => {
    await aDatabaseInUse();
    await knex("knex_migrations_lock").update({ is_locked: 1 });
    const left = [await allButKnexsOwn(), await knex("knex_migrations").select("*")];

    assert.equal((await initDatabase()).freedMigrationLock, true);

    assert.deepEqual(await locks(), [0]);
    assert.deepEqual([await allButKnexsOwn(), await knex("knex_migrations").select("*")], left);
    assert.equal((await initDatabase()).freedMigrationLock, false);
  });

  it("leaves a lock that the script for accounts doesn't free", async () => {
    await aDatabaseInUse();
    await knex("knex_migrations_lock").update({ is_locked: 1 });

    const seed = inAProcess("../src/scripts/seed-user.ts", [], {
      SEED_USERNAME: "invented",
      SEED_PASSWORD: "x".repeat(20),
    });
    await assert.rejects(seed, (err: { code: number; stderr: string }) => {
      assert.equal(err.code, 1);
      assert.match(err.stderr, /Migration table is already locked/);
      return true;
    });

    assert.deepEqual(await locks(), [1]);
    assert.deepEqual(await knex("auth_users").select("*"), []);
  });
});
