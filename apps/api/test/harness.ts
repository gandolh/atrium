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

export async function buildTestApp(options: { wardClient?: WardClient } = {}): Promise<TestApp> {
  const { accounts } = await initDatabase();
  const app = await buildApp({ accounts, wardClient: options.wardClient });
  app.log.level = "silent";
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
