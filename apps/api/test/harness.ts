import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { initDatabase } from "../src/db/bootstrap.js";
import { closeDatabase } from "../src/db/knex.js";
import { MEMBER_ROLE, SESSION_COOKIE } from "../src/plugins/auth/index.js";
import type { Accounts, WardClient } from "../vendor/ward/ward-auth.js";

export interface TestApp {
  app: FastifyInstance;
  accounts: Accounts;
  signIn: (id: string, role?: string) => Promise<string>;
  close: () => Promise<void>;
}

export interface LogLine {
  level: number;
  msg: string;
  path?: string;
  err?: { message: string };
}

/** Logs nothing, or gives `log` each line at `warn` and above. */
export async function buildTestApp({
  wardClient,
  log,
}: { wardClient?: WardClient; log?: (line: LogLine) => void } = {}): Promise<TestApp> {
  const { accounts } = await initDatabase();
  const stream = { write: (line: string) => log?.(JSON.parse(line) as LogLine) };
  const app = await buildApp({
    accounts,
    wardClient,
    server: { logger: { level: log === undefined ? "silent" : "warn", stream } },
  });
  await app.ready();
  return {
    app,
    accounts,
    signIn: async (id, role = MEMBER_ROLE) => {
      if (!(await accounts.findUserById(id))) {
        await accounts.createUser({ id, username: id, role });
      }
      const { token } = await accounts.startSession(id);
      return `${SESSION_COOKIE}=${token}`;
    },
    close: async () => {
      await app.close();
      await closeDatabase();
    },
  };
}
