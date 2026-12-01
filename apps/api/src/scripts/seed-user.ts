import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { seedUsers, type Accounts } from "../../vendor/ward/ward-auth.js";
import { openMigratedAccounts } from "../db/bootstrap.js";
import { loadSeedConfig } from "../config.js";
import { closeDatabase } from "../db/knex.js";
import { JUKEBOX_ROLE, MEMBER_ROLE } from "../plugins/auth/index.js";

const ROLES = [MEMBER_ROLE, JUKEBOX_ROLE];

class Muted extends Writable {
  muted = false;
  override _write(chunk: Buffer, _encoding: BufferEncoding, done: () => void): void {
    if (!this.muted) process.stdout.write(chunk);
    done();
  }
}

const SET_PASSWORD = "--set-password";

function parseArgs(args: readonly string[]): { setPassword: boolean } {
  let setPassword = false;
  for (const arg of args) {
    if (arg === SET_PASSWORD) setPassword = true;
    else throw new Error(`Unknown option ${JSON.stringify(arg)}. The only option is ${SET_PASSWORD}.`);
  }
  return { setPassword };
}

async function ask(setPassword: boolean): Promise<{ username: string; password: string; role: string }> {
  const seed = loadSeedConfig();
  let username = seed.username;
  let password = seed.password;
  let role = setPassword ? MEMBER_ROLE : seed.role;
  if (username && password) return { username, password, role: role || MEMBER_ROLE };

  if (!process.stdin.isTTY) {
    throw new Error("Set SEED_USERNAME and SEED_PASSWORD (and optionally SEED_ROLE), or run this in a terminal.");
  }
  const output = new Muted();
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  try {
    if (!username) username = (await prompt.question("Username: ")).trim();
    if (!role) role = (await prompt.question(`Role (${ROLES.join(" or ")}) [${MEMBER_ROLE}]: `)).trim();
    if (!password) {
      process.stdout.write("Password: ");
      output.muted = true;
      password = await prompt.question("");
      output.muted = false;
      process.stdout.write("\n");
    }
  } finally {
    prompt.close();
  }
  return { username, password, role: role || MEMBER_ROLE };
}

async function setPasswordOf(accounts: Accounts, username: string, password: string): Promise<void> {
  const existing = await accounts.findUserByUsername(username);
  if (!existing) {
    throw new Error(`No account is named ${JSON.stringify(username)}. Run without ${SET_PASSWORD} to create it.`);
  }
  await accounts.setPassword(existing.id, password);
  console.log(
    `Set a new password for ${existing.username}, and signed out its sessions. ` +
      `Its role (${existing.role}) and everything it owns are unchanged.`,
  );
}

async function main(): Promise<void> {
  const { setPassword } = parseArgs(process.argv.slice(2));
  const user = await ask(setPassword);
  if (!ROLES.includes(user.role)) {
    throw new Error(`SEED_ROLE must be ${ROLES.join(" or ")}, not ${JSON.stringify(user.role)}.`);
  }
  const accounts = await openMigratedAccounts();
  try {
    if (setPassword) {
      await setPasswordOf(accounts, user.username, user.password);
      return;
    }
    const result = await seedUsers(accounts, [user]);
    console.log(
      result.created.length > 0
        ? `Created ${result.created.join(", ")} (${user.role}).`
        : `${user.username} already exists; left as it is. ${SET_PASSWORD} sets a new password on it.`,
    );
  } finally {
    await closeDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
  void closeDatabase();
});
