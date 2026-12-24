import type { Locator, Page } from "@playwright/test";

import { expect as expectSoon, signIn, test } from "./fixtures";

// A profile that still has notes or LaTeX projects is not deleted at the first press. The dialog then says what moves
// to the default profile, and its button says that it moves and deletes.

const expect = expectSoon.configure({ timeout: 20_000 });
test.describe.configure({ timeout: 90_000 });

const NAME = "Leaving soon";

interface Profile {
  id: string;
  name: string;
  isDefault: boolean;
}

function api(baseURL: string, path: string): string {
  return `${process.env.E2E_API_URL ?? new URL("/atrium-api", baseURL).toString()}${path}`;
}

class Account {
  private readonly page: Page;
  private readonly baseURL: string;
  private readonly made: string[] = [];
  private leaving: Profile | null = null;
  private staying: Profile | null = null;

  constructor(page: Page, baseURL: string) {
    this.page = page;
    this.baseURL = baseURL;
  }

  private async send<T>(method: "POST" | "GET" | "DELETE", path: string, data?: unknown): Promise<T | undefined> {
    const answer = await this.page.context().request.fetch(api(this.baseURL, path), {
      method,
      headers: { Origin: new URL(this.baseURL).origin },
      data,
    });
    if (!answer.ok() || answer.status() === 204) return undefined;
    return (await answer.json()) as T;
  }

  /** A second profile that owns one thing of each kind named, with the default profile active again afterwards. */
  async profileWith(kinds: readonly ("/notes" | "/latex")[]): Promise<void> {
    await signIn(this.page, this.baseURL);
    const profiles = (await this.send<Profile[]>("GET", "/profiles")) ?? [];
    this.staying = profiles.find((p) => p.isDefault) ?? null;
    this.leaving = (await this.send<Profile>("POST", "/profiles", { name: NAME, color: "sky" })) ?? null;
    expect(this.staying, "the scratch account has a default profile").not.toBeNull();
    expect(this.leaving, "the second profile is made").not.toBeNull();
    await this.send("POST", `/profiles/${this.leaving?.id}/activate`);
    for (const kind of kinds) {
      const thing = await this.send<{ id: string }>("POST", kind, { title: "Left behind" });
      expect(thing, `${kind} is made`).toBeDefined();
      this.made.push(`${kind}/${thing?.id}`);
    }
    await this.send("POST", `/profiles/${this.staying?.id}/activate`);
  }

  // Whatever the test left: the things under either profile, then the second profile itself.
  async clear(): Promise<void> {
    for (const profile of [this.leaving, this.staying]) {
      if (!profile) continue;
      await this.send("POST", `/profiles/${profile.id}/activate`);
      for (const path of this.made) await this.send("DELETE", path);
    }
    if (this.leaving) await this.send("DELETE", `/profiles/${this.leaving.id}`);
  }
}

/** The dialog after "Delete" in the second profile's row. */
async function askToDelete(page: Page): Promise<Locator> {
  await page.goto("profiles");
  await page
    .getByText(NAME, { exact: true })
    .locator("xpath=ancestor::*[.//button[normalize-space()='Delete']][1]")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: `Delete ${NAME}?` });
  await expect(dialog).toBeVisible();
  return dialog;
}

const it = test.extend<{ account: Account }>({
  account: async ({ page, baseURL }, use) => {
    if (!baseURL) throw new Error("no base URL");
    const account = new Account(page, baseURL);
    await use(account);
    await account.clear();
  },
});

test.describe("the button that deletes a profile", () => {
  const CASES = [
    { has: "notes", kinds: ["/notes"] },
    { has: "LaTeX projects", kinds: ["/latex"] },
    { has: "notes and LaTeX projects", kinds: ["/notes", "/latex"] },
  ] as const;

  for (const { has, kinds } of CASES) {
    it(`reads "Move & delete" once the dialog says that ${has} move`, async ({ page, account }) => {
      await account.profileWith(kinds);
      const dialog = await askToDelete(page);
      const confirm = dialog.getByRole("button").last();
      await expect(confirm).toHaveText("Delete");

      await confirm.click();
      await expect(dialog.getByText(/Deleting will move (it|them) to/)).toBeVisible();
      await expect(confirm).toHaveText("Move & delete");
    });
  }

  it('reads "Delete" for a profile with nothing to move, and deletes at the first press', async ({ page, account }) => {
    await account.profileWith([]);
    const dialog = await askToDelete(page);
    const confirm = dialog.getByRole("button").last();
    await expect(confirm).toHaveText("Delete");

    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(NAME, { exact: true })).toHaveCount(0);
  });
});
