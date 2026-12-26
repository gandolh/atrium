import type { Page } from "@playwright/test";

import { it, PAST_THE_DEBOUNCE_MS, type Book, type Devices } from "./devices";
import { expect, test } from "./fixtures";

// Where a downloaded document opens once the server is back. A page counts in the version it was read in, and in no
// other. The other device leaves page 2, and the phone reads on to page 5 without a network.

test.describe.configure({ timeout: 90_000 });

type Copy = "a copy" | "a copy from before";
type Versions = "one version" | "two versions" | "a second version since";
type Server = "the newest version" | "the older version" | "no version";
interface Opened {
  edition: "First" | "Second";
  page: string;
}

const first = (page: string): Opened => ({ edition: "First", page });
const second = (page: string): Opened => ({ edition: "Second", page });

const ROWS: { copies: Copy[]; versions: Versions; server: Server; alone: Opened; unread: Opened }[] = [
  {
    copies: ["a copy", "a copy from before"],
    versions: "one version",
    server: "the newest version",
    alone: first("5"),
    unread: first("2"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "one version",
    server: "no version",
    alone: first("5"),
    unread: first("1"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "two versions",
    server: "the newest version",
    alone: second("5"),
    unread: second("2"),
  },
  {
    copies: ["a copy"],
    versions: "two versions",
    server: "the older version",
    alone: first("5"),
    unread: first("2"),
  },
  // Before 2026-12-23 the newest version was downloaded, whatever the reader was in.
  {
    copies: ["a copy from before"],
    versions: "two versions",
    server: "the older version",
    alone: second("5"),
    unread: first("2"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "two versions",
    server: "no version",
    alone: second("5"),
    unread: second("1"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "a second version since",
    server: "the newest version",
    alone: second("2"),
    unread: second("2"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "a second version since",
    server: "the older version",
    alone: first("5"),
    unread: first("2"),
  },
  {
    copies: ["a copy", "a copy from before"],
    versions: "a second version since",
    server: "no version",
    alone: second("1"),
    unread: second("1"),
  },
];

async function expectEdition(phone: Page, edition: string): Promise<void> {
  await expect(phone.getByText(`${edition} edition, sheet`).first()).toBeVisible({ timeout: 20_000 });
}

async function readElsewhere(devices: Devices, book: Book, server: Server): Promise<void> {
  const [newest, older] = (await devices.versionsOf(book)).versions;
  if (server === "no version") return;
  // An hour ago, so a step of the machine's clock can't make it later than what is read here.
  await devices.readElsewhere(book, "2", (server === "the newest version" ? newest : older)?.id, 60);
}

async function expectOpened(devices: Devices, book: Book, { edition, page }: Opened): Promise<void> {
  const { phone } = devices;
  await expectEdition(phone, edition);
  expect(await devices.settledPage()).toBe(page);
  await expectEdition(phone, edition);
  expect(await devices.placeOnServer(book)).toBe(page);
  const { versions, currentVersionId } = await devices.versionsOf(book);
  if (versions.length === 1) return;
  const [no, id] = edition === "First" ? [1, versions[1]?.id] : [2, versions[0]?.id];
  expect(currentVersionId, "the server has the page in that version").toBe(id);
  await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText(`Version ${no}`);
}

for (const { copies, versions, server, alone, unread } of ROWS) {
  for (const copy of copies) {
    test.describe(`${copy}, ${versions}, and the server has ${server}`, () => {
      async function prepare(devices: Devices): Promise<Book> {
        const book = await devices.publish(...(versions === "two versions" ? ["First", "Second"] : ["First"]));
        // The download goes by the version that the reader is in.
        const isReadFirst = versions === "two versions" && copy === "a copy";
        if (isReadFirst) await readElsewhere(devices, book, server);
        await devices.download(book);
        if (copy === "a copy from before") await devices.forgetWhichFileTheCopyIs(book);
        if (versions === "a second version since") await devices.publishAgain(book.projectId ?? "", "Second");
        if (!isReadFirst) await readElsewhere(devices, book, server);
        return book;
      }

      it(`opens the ${alone.edition.toLowerCase()} at ${alone.page} after reading without a network`, async ({
        devices,
      }) => {
        const book = await prepare(devices);
        devices.libraryNetwork("refuses");
        await devices.openByAddress(book);
        await devices.goToPage("5");
        devices.libraryNetwork("works");
        await devices.openByAddress(book);
        await expectOpened(devices, book, alone);
      });

      it(`opens the ${unread.edition.toLowerCase()} at ${unread.page} when it wasn't read`, async ({ devices }) => {
        const book = await prepare(devices);
        await devices.openByAddress(book);
        await expectOpened(devices, book, unread);
      });
    });
  }
}

test.describe("a document with versions", () => {
  it("opens where it was read, right after its first reading", async ({ devices }) => {
    const book = await devices.publish("First", "Second");
    await devices.phone.goto("");
    await devices.openFromHome(book);
    await devices.goToPage("5");
    await devices.backToHome(book);
    await devices.openFromHome(book);
    await expectOpened(devices, book, second("5"));
  });

  it("opens at the start of a version that came out since it was read", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First", "Second");
    await phone.goto("");
    await devices.openFromHome(book);
    await devices.goToPage("5");
    await devices.backToHome(book);
    await devices.publishAgain(book.projectId ?? "", "Third");
    await devices.openFromHome(book);
    await expectEdition(phone, "Third");
    expect(await devices.settledPage()).toBe("1");
    await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText("Version 3");
    const { versions, currentVersionId } = await devices.versionsOf(book);
    expect(currentVersionId).toBe(versions[0]?.id);
  });

  it("opens at the start when nobody can say which version the server's page is in", async ({ devices }) => {
    const book = await devices.publish("First");
    await devices.readElsewhere(book, "4");
    await devices.publishAgain(book.projectId ?? "", "Second");
    expect(await devices.placeOnServer(book)).toBe("4");
    await devices.openByAddress(book);
    await expectOpened(devices, book, second("1"));
  });

  it("goes from one version to another and back, and to the one that is left", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First", "Second");
    await devices.openByAddress(book);
    await devices.goToPage("4");
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));
    await devices.goToPage("3");
    await devices.chooseVersion(2);
    await expectOpened(devices, book, second("4"));

    await phone.keyboard.press("Shift");
    await phone.getByRole("button", { name: "Choose a version" }).click();
    await phone.getByRole("button", { name: "Delete version 2" }).click();
    await phone.getByRole("button", { name: "Delete?" }).click();
    await expectOpened(devices, book, first("3"));
  });

  it("goes from a long version to a short one and back, each at its own page", async ({ devices }) => {
    const book = await devices.publish("First");
    await devices.publishAgain(book.projectId ?? "", "Second", 12);
    await devices.openByAddress(book);
    await devices.goToPage("10");
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));
    await devices.goToPage("4");
    await devices.chooseVersion(2);
    await expectOpened(devices, book, second("10"));
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("4"));
  });

  it("opens at the last page when the server's page is past the end", async ({ devices }) => {
    const book = await devices.publish("First");
    await devices.publishAgain(book.projectId ?? "", "Second", 12);
    const [, older] = (await devices.versionsOf(book)).versions;
    await devices.readElsewhere(book, "9", older?.id);
    await devices.openByAddress(book);
    await expectOpened(devices, book, first("6"));
  });

  it("changes no place with a version whose file can't be read", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First");
    await devices.publishAgain(book.projectId ?? "", "Second", 12);
    await devices.openByAddress(book);
    await devices.goToPage("10");
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));

    const file = `**/library/${book.id}/file*`;
    await phone.route(file, (route) => route.fulfill({ contentType: "application/pdf", body: "not a document" }));
    await devices.chooseVersion(2);
    await expect(phone.getByRole("button", { name: "Choose a version" })).toContainText("Version 2");
    await phone.waitForTimeout(PAST_THE_DEBOUNCE_MS);
    const { versions, currentVersionId } = await devices.versionsOf(book);
    expect(currentVersionId, "the server still has the place in the first").toBe(versions[1]?.id);

    await phone.unroute(file);
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));
    await devices.chooseVersion(2);
    await expectOpened(devices, book, second("10"));
  });

  it("opens the version that is left at its start when the one that was read is deleted", async ({ devices }) => {
    const book = await devices.publish("First", "Second");
    const [newest] = (await devices.versionsOf(book)).versions;
    if (!newest) throw new Error("nothing was published");
    await devices.readElsewhere(book, "5", newest.id);
    await devices.deleteVersion(book, newest.id);
    await devices.openByAddress(book);
    await expectOpened(devices, book, first("1"));
  });

  it("keeps the page of an older version that was chosen while the server was slow", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.publish("First", "Second");
    await devices.download(book);
    const row = new RegExp(`/library/${book.id}$`);
    await phone.route(row, () => undefined);
    await devices.openByAddress(book);
    await expectEdition(phone, "Second");
    await phone.unroute(row);
    await devices.chooseVersion(1);
    await expectEdition(phone, "First");
    await devices.goToPage("3");
    await devices.openByAddress(book);
    await expectOpened(devices, book, first("3"));
  });

  for (const heard of ["with", "without"] as const) {
    it(`tells the server which version was picked at the same page, opened ${heard} its word`, async ({ devices }) => {
      const book = await devices.publish("First", "Second");
      await devices.download(book);
      if (heard === "without") devices.libraryNetwork("refuses");
      await devices.openByAddress(book);
      await expectEdition(devices.phone, "Second");
      devices.libraryNetwork("works");
      await devices.chooseVersion(1);
      await expectOpened(devices, book, first("1"));
    });
  }

  it("counts a version that was picked beside a converted copy as read now", async ({ devices }) => {
    await devices.setPhoneClock(-30);
    const book = await devices.publish("First", "Second");
    await devices.pair(book, await devices.upload("epub"));
    await devices.openByAddress(book);
    await expectEdition(devices.phone, "Second");
    await devices.settledPage();
    await devices.readElsewhere(book, "4", (await devices.versionsOf(book)).versions[0]?.id);
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));
  });

  it("keeps up with scrolling in a version that was picked in scroll view", async ({ devices }) => {
    const { phone } = devices;
    // The view is the profile's, and other specs use the same one.
    await phone.route("**/profiles/*/preferences", (route) => route.abort());
    const book = await devices.publish("First", "Second");
    await devices.openByAddress(book);
    await phone.keyboard.press("Shift");
    await phone.getByRole("button", { name: "Switch to scroll view" }).click();
    await devices.goToPage("3");
    await devices.chooseVersion(1);
    await expectOpened(devices, book, first("1"));
    await phone.locator('[data-page="4"]').evaluate((sheet) => sheet.scrollIntoView({ block: "start" }));
    await expectOpened(devices, book, first("4"));

    await devices.chooseVersion(2);
    await expectOpened(devices, book, second("3"));
    await expect(phone.locator('[data-page="3"]')).toBeInViewport();
  });

  it("sends a page that was turned after it opened without the server", async ({ devices }) => {
    const book = await devices.publish("First", "Second");
    await devices.download(book);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    devices.libraryNetwork("works");
    await devices.goToPage("3");
    const { versions, currentVersionId } = await devices.versionsOf(book);
    expect(currentVersionId).toBe(versions[0]?.id);
    expect(await devices.placeOnServer(book)).toBe("3");
  });

  it("opens at the phone's page when its clock is ahead and Home is sending that page too", async ({ devices }) => {
    const { phone } = devices;
    await phone.addInitScript(() => {
      const now = Date.now;
      Date.now = () => now() + 3_600_000;
    });
    const book = await devices.publish("First", "Second");
    const [newest] = (await devices.versionsOf(book)).versions;
    await devices.readElsewhere(book, "2", newest?.id);
    await devices.download(book);
    devices.libraryNetwork("refuses");
    await devices.openByAddress(book);
    await devices.goToPage("5");

    devices.writes.length = 0;
    await phone.route("**/progress", async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.fallback();
    });
    devices.libraryNetwork("works");
    await phone.goto("");
    await devices.openFromHome(book);
    expect(devices.writes.length, "both sent it").toBeGreaterThan(1);
    await expectOpened(devices, book, second("5"));
  });
});
