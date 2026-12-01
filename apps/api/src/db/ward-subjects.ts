import type { Knex } from "knex";
import { UsernameTakenError, createWardIdentities, type Accounts } from "../../vendor/ward/ward-auth.js";
import { knex } from "./knex.js";

export const MIGRATED_ROLE = "member";

export async function linkWardSubjects(accounts: Accounts, db: Knex = knex): Promise<string[]> {
  const identities = createWardIdentities({ accounts });
  const rows = (await db("profiles").distinct("subject")) as { subject: string }[];
  const created: string[] = [];

  for (const { subject } of rows) {
    if (await accounts.findUserById(subject)) continue;
    if (await identities.findUserBySubject(subject)) continue;
    await createWithPlaceholder(identities, subject);
    created.push(subject);
  }
  return created;
}

async function createWithPlaceholder(
  identities: ReturnType<typeof createWardIdentities>,
  subject: string,
): Promise<void> {
  for (const length of [8, 12, 16, subject.length]) {
    try {
      await identities.createLinkedUser({
        subject,
        id: subject,
        username: `user-${subject.slice(0, length)}`,
        role: MIGRATED_ROLE,
      });
      return;
    } catch (error) {
      if (!(error instanceof UsernameTakenError) || length >= subject.length) throw error;
    }
  }
}
