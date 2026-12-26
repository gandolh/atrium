import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import type { Knex } from "knex";
import {
  DATA_DIR,
  DB_PATH,
  DOCUMENT_VERSIONS_DIR,
  LATEX_PROJECTS_DIR,
  LIBRARY_FILES_DIR,
  THUMBNAILS_DIR,
} from "../config.js";
import { knex } from "./knex.js";
import { migrationSource } from "./migrations/index.js";
import { isUniqueViolation } from "./errors.js";
import { openAccounts } from "./auth-store.js";
import { linkWardSubjects } from "./ward-subjects.js";
import type { Accounts } from "../../vendor/ward/ward-auth.js";

export const CONVERT_INTERRUPTED_ERROR =
  "The conversion stopped when the server restarted. Nothing was lost — start it again when you're ready.";

const MIGRATIONS_TABLE = "knex_migrations";
const LOCK_TABLE = `${MIGRATIONS_TABLE}_lock`;

/**
 * Knex sets its lock before the first migration and takes it off after the last record, in writes of their own, so a
 * killed process leaves it on and every later run refuses.
 */
async function freeLeftOverLock(): Promise<boolean> {
  if (!(await knex.schema.hasTable(LOCK_TABLE))) return false;
  if (!(await knex(LOCK_TABLE).where({ is_locked: 1 }).first())) return false;
  await knex.migrate.forceFreeMigrationsLock({ tableName: MIGRATIONS_TABLE });
  return true;
}

/**
 * Also starts on a database that a newer server has upgraded: from here on a migration only adds, so this code goes on
 * working. Some older ones drop or delete, and every build that has this setting lists those.
 *
 * `freeLock` is for the server's start alone. One server runs on a library, so a lock it finds there is always one that
 * an earlier process left. A script may run while a server starts, and has to respect it. Answers whether one was freed.
 */
export async function runMigrations(options: { freeLock?: boolean } = {}): Promise<boolean> {
  const freed = options.freeLock === true && (await freeLeftOverLock());
  await knex.migrate.latest({
    migrationSource,
    tableName: MIGRATIONS_TABLE,
    disableTransactions: true,
    disableMigrationsListValidation: true,
  });
  return freed;
}

export async function ensureDefaultProfile(subject: string, db: Knex = knex): Promise<void> {
  const existing = await db("profiles").where({ subject }).first();
  if (existing) return;

  try {
    await db("profiles").insert({
      id: randomUUID(),
      subject,
      name: "Default",
      color: "cream",
      is_default: 1,
      preferences: null,
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}

async function settleConvertStatuses(): Promise<void> {
  const convertedBook = () =>
    knex("books as converted").select(knex.raw("1")).whereRaw("converted.converted_from = books.id");
  await knex("books")
    .whereNotIn("convert_status", ["ready", "poor"])
    .whereExists(convertedBook())
    .update({ convert_status: "ready", convert_error: null });
  await knex("books")
    .whereIn("convert_status", ["ready", "poor"])
    .whereNotExists(convertedBook())
    .update({ convert_status: "none", convert_error: null, convert_started_at: null });
}

export async function reapInterruptedConversions(): Promise<number> {
  return knex("books")
    .where({ convert_status: "running" })
    .update({ convert_status: "failed", convert_error: CONVERT_INTERRUPTED_ERROR });
}

export async function reapInterruptedLatexCompiles(): Promise<number> {
  return knex("latex_projects").where({ compile_status: "running" }).update({ compile_status: "failed" });
}

export async function openMigratedAccounts(): Promise<Accounts> {
  refuseFreshDatabaseBesideFiles();
  await runMigrations();
  return openAccounts();
}

export interface MigratedAccount {
  subject: string;
  username: string;
}

export interface BootDatabase {
  accounts: Accounts;
  migratedAccounts: MigratedAccount[];
  freedMigrationLock: boolean;
}

export async function initDatabase(): Promise<BootDatabase> {
  refuseFreshDatabaseBesideFiles();
  const freedMigrationLock = await runMigrations({ freeLock: true });
  const accounts = await openAccounts();
  const subjects = await linkWardSubjects(accounts);
  const migratedAccounts: MigratedAccount[] = [];
  for (const subject of subjects) {
    const user = await accounts.findUserById(subject);
    if (user) migratedAccounts.push({ subject, username: user.username });
  }
  await settleConvertStatuses();
  await reapInterruptedConversions();
  await reapInterruptedLatexCompiles();
  return { accounts, migratedAccounts, freedMigrationLock };
}

export interface BootLog {
  warn(detail: object, message: string): void;
}

export function logMigratedAccounts(
  log: BootLog,
  migrated: readonly MigratedAccount[],
  options: { signInWithWard: boolean },
): void {
  for (const { subject, username } of migrated) {
    const howIn = options.signInWithWard
      ? "sign in with Ward, then set a password in Settings"
      : "Sign in with Ward is off, so it has no way in: set the WARD_OIDC_* variables and sign in " +
        `with Ward, or give it a password with seed:user --set-password and SEED_USERNAME=${username}`;
    log.warn({ subject, username }, `Ward subject ${subject} is now ${username} with no password: ${howIn}`);
  }
}

function refuseFreshDatabaseBesideFiles(): void {
  if (existsSync(DB_PATH)) return;

  const populated = [LIBRARY_FILES_DIR, THUMBNAILS_DIR].filter(
    (dir) => existsSync(dir) && readdirSync(dir).some((name) => !name.startsWith(".")),
  );
  if (populated.length === 0) return;

  throw new Error(
    `Refusing to create a new database at ${DB_PATH}: there are already files in ${populated.join(" and ")}, ` +
      "so a storage root is pointing somewhere unintended. Resolved roots: " +
      `data ${DATA_DIR}, library ${LIBRARY_FILES_DIR}, thumbnails ${THUMBNAILS_DIR}, ` +
      `latex ${LATEX_PROJECTS_DIR}, versions ${DOCUMENT_VERSIONS_DIR}.`,
  );
}
