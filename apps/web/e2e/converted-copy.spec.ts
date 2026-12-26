import type { Locator, Page } from "@playwright/test";

import { it, pageField, type Book, type Devices } from "./devices";
import { expect, test } from "./fixtures";

const NOT_ON_THE_SERVER = "Its file isn't on the server.";
const NOT_FINISHED = "The download didn't finish. The connection may have dropped.";
const IS_A_COPY = "This is a converted copy. Delete it to go back to the original PDF.";

test.describe.configure({ timeout: 90_000 });

const switchButton = (page: Page): Locator => page.getByRole("button", { name: /^Switch to EPUB/ });
const convertButton = (page: Page): Locator => page.getByRole("button", { name: "Convert to EPUB" });
const deleteButton = (page: Page): Locator => page.getByRole("button", { name: "Delete the EPUB" });
const question = (page: Page): Locator => page.getByRole("dialog", { name: "Delete the converted EPUB?" });
const showOriginal = (page: Page): Locator => page.getByRole("button", { name: "Show original PDF" });
const addressOf = (page: Page): string | null => new URL(page.url()).searchParams.get("book");

/** What the phone asks to be deleted, in order. */
function deletesOf(page: Page): string[] {
  const deletes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") deletes.push(new URL(request.url()).pathname.replace(/^.*\/library/, ""));
  });
  return deletes;
}

/** The server's own words for a book whose file is gone from the library folder. */
async function loseFileOf(page: Page, id: string): Promise<() => Promise<void>> {
  const file = `**/library/${id}/file`;
  await page.route(file, (route) => route.fulfill({ status: 404, json: { error: "Book file not found." } }));
  return () => page.unroute(file);
}

/** Opens the popover and presses the button of the same name in it. */
async function choose(page: Page, name: string | RegExp): Promise<void> {
  await page.keyboard.press("Shift");
  await page.getByRole("button", { name }).click();
  await page.getByRole("dialog").getByRole("button", { name }).click();
}

async function askToDelete(page: Page): Promise<void> {
  await page.keyboard.press("Shift");
  await switchButton(page).click();
  await deleteButton(page).click();
  await expect(question(page)).toBeVisible();
}

test.describe("Home opens the one of the two that was read last", () => {
  const A_PLACE_IN_THE_COPY = "epubcfi(/6/2!/4/2)";

  /**
   * The original is at page 3, and two pages of the copy were read after it. The phone's clock is behind, so every
   * opening is half an hour older than a page turn, whatever the clock of this machine does.
   */
  async function readOnInTheCopy(devices: Devices): Promise<{ book: Book; copy: string; page: string }> {
    const { phone } = devices;
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    await devices.readElsewhere(book, "3", undefined, 60);
    const copy = await devices.convert(book);
    await phone.goto("");
    await devices.openFromHome(book);
    expect(await devices.settledPage()).toBe("3");
    await choose(phone, /^Switch to EPUB/);
    await expect(showOriginal(phone)).toBeVisible();
    await devices.settledPage();
    const page = await devices.turnPages(2);
    await devices.backToHome(book);
    return { book, copy, page };
  }

  /** The copy was read an hour ago, and the original half an hour before that. */
  async function readTheCopyLast(devices: Devices): Promise<{ book: Book; copy: string }> {
    await devices.setPhoneClock(-30);
    const book = await devices.upload("pdf");
    const copy = await devices.convert(book);
    await devices.readElsewhere(book, "5", undefined, 90);
    await devices.readElsewhere({ ...book, id: copy }, A_PLACE_IN_THE_COPY, undefined, 60);
    await devices.phone.goto("");
    return { book, copy };
  }

  for (const isReloaded of [false, true]) {
    it(`the copy, at its own page${isReloaded ? ", after Home was loaded again" : ""}`, async ({ devices }) => {
      const { phone } = devices;
      const { book, page } = await readOnInTheCopy(devices);
      if (isReloaded) await phone.reload();
      await devices.openFromHome(book);
      await expect(showOriginal(phone)).toBeAttached();
      expect(await devices.settledPage()).toBe(page);
      await expect(showOriginal(phone)).toBeAttached();
      expect(await devices.placeOnServer(book), "the original stays where it was").toBe("3");
    });
  }

  it("neither of them as long as the server hasn't said which", async ({ devices }) => {
    const { phone } = devices;
    const { book, copy, page } = await readOnInTheCopy(devices);
    const place = await devices.holdFirstAnswer(new RegExp(`/library/${copy}$`));
    await phone
      .getByRole("button", { name: `Open ${book.title}` })
      .first()
      .click();
    await expect.poll(place.asked).toBe(1);
    await expect(phone.getByRole("progressbar", { name: "Downloading book" })).toBeVisible();
    await expect(phone.locator(".epub-container")).toHaveCount(0);
    place.letGo();
    await expect(showOriginal(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe(page);
  });

  it("the original, once it was chosen in the copy that Home opened", async ({ devices }) => {
    const { phone } = devices;
    const { book } = await readTheCopyLast(devices);
    await devices.openFromHome(book);
    await expect(showOriginal(phone)).toBeAttached();
    await devices.settledPage();

    await choose(phone, "Show original PDF");
    await expect(switchButton(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe("5");
    await devices.backToHome(book);
    await devices.openFromHome(book);
    await expect(switchButton(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe("5");
    await expect(switchButton(phone)).toBeAttached();
  });

  it("the copy, under its own address: a reload opens it again, and Back leads to Home", async ({ devices }) => {
    const { phone } = devices;
    const { book, copy } = await readTheCopyLast(devices);
    await devices.openFromHome(book);
    await expect.poll(() => addressOf(phone)).toBe(copy);
    await phone.reload();
    await expect(showOriginal(phone)).toBeAttached({ timeout: 20_000 });
    expect(addressOf(phone)).toBe(copy);

    await phone.goBack();
    await expect(phone.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
  });

  it("the one that was asked for, when the server doesn't say", async ({ devices }) => {
    const { phone } = devices;
    const { book, copy } = await readTheCopyLast(devices);
    await phone.route(new RegExp(`/library/${copy}$`), (route) =>
      route.fulfill({ status: 500, json: { error: "No." } }),
    );
    await devices.openFromHome(book);
    await expect(switchButton(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe("5");
    expect(addressOf(phone)).toBe(book.id);
  });

  it("the one that was asked for, without a network, when it is only loaded", async ({ devices }) => {
    const { phone } = devices;
    const { book, copy } = await readTheCopyLast(devices);
    await devices.openFromHome(book);
    await expect(showOriginal(phone)).toBeAttached();
    await choose(phone, "Show original PDF");
    await expect(switchButton(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe("5");
    await devices.backToHome(book);
    await devices.readElsewhere({ ...book, id: copy }, A_PLACE_IN_THE_COPY);

    // The phone says that it is offline, and a request fails. Really offline the PDF couldn't get its worker here.
    devices.libraryNetwork("refuses");
    await phone.evaluate(() => window.dispatchEvent(new Event("offline")));
    await devices.openFromHome(book);
    await expect(switchButton(phone)).toBeAttached();
    expect(await devices.settledPage()).toBe("5");
  });
});

test.describe("the popover of a finished conversion", () => {
  it("deletes the copy after a question, and the book can be converted again", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const copy = await devices.convert(book);
    const deletes = deletesOf(phone);
    await devices.openByAddress(book);
    await devices.goToPage("4");

    await askToDelete(phone);
    await expect(question(phone)).toContainText(
      "The original PDF stays. Your place in the EPUB is lost. You can convert it again later.",
    );
    await question(phone).getByRole("button", { name: "Cancel" }).click();
    await expect(question(phone)).toBeHidden();
    await expect(switchButton(phone), "the focus is back where the question came from").toBeFocused();
    expect(deletes).toEqual([]);
    expect((await devices.conversionOf(book)).convertedTo).toBe(copy);

    await askToDelete(phone);
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(convertButton(phone)).toBeVisible();
    await expect(question(phone)).toBeHidden();
    await expect(convertButton(phone)).toBeFocused();
    expect(deletes).toEqual([`/${book.id}/convert`]);
    expect(await devices.conversionOf(book)).toMatchObject({ convertedTo: null, convertStatus: "none" });
    await expect(pageField(phone), "the original stays where it was").toHaveValue("4");
  });

  it("asks for the list again after the delete, and the question ends once that has come", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.convert(book);
    await devices.openByAddress(book);
    await askToDelete(phone);
    const list = await devices.holdFirstAnswer(/\/atrium-api\/library\?sort=/);

    const deleted = phone.waitForResponse((answer) => answer.request().method() === "DELETE");
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await deleted;
    await expect.poll(list.asked, "the list is asked for").toBeGreaterThan(0);
    await expect(question(phone)).toBeVisible();
    list.letGo();
    await expect(question(phone)).toBeHidden();
    await expect(convertButton(phone)).toBeVisible();
  });

  it("is used with the keyboard alone", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.convert(book);
    await devices.openByAddress(book);

    await switchButton(phone).focus();
    await phone.keyboard.press("Enter");
    for (let i = 0; i < 4 && !(await deleteButton(phone).evaluate((el) => el === document.activeElement)); i++)
      await phone.keyboard.press("Tab");
    await expect(deleteButton(phone)).toBeFocused();
    await phone.keyboard.press("Enter");
    await expect(question(phone).getByRole("button", { name: "Cancel" })).toBeFocused();
    await phone.keyboard.press("Escape");
    await expect(question(phone)).toBeHidden();
    await expect(switchButton(phone)).toBeFocused();
    expect((await devices.conversionOf(book)).convertedTo).not.toBeNull();
  });

  it("says once that the delete failed, in the question, and can try again", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.convert(book);
    await devices.openByAddress(book);
    await phone.route("**/convert", (route) => route.fulfill({ status: 500, json: { error: "It broke." } }));

    await askToDelete(phone);
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(question(phone).getByRole("alert")).toHaveText("Couldn't delete it. Try again.");
    await expect(phone.locator("[data-type=error]")).toHaveCount(0);
    await question(phone).getByRole("button", { name: "Cancel" }).click();
    await askToDelete(phone);
    await expect(question(phone).getByRole("alert"), "an old error doesn't come back").toHaveCount(0);

    await phone.unroute("**/convert");
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(convertButton(phone)).toBeVisible();
  });
});

test.describe("a book whose file is gone", () => {
  /** The copy was read last, so Home opens that. */
  async function openCopyFromHome(devices: Devices, book: Book, copy: string): Promise<void> {
    await devices.readElsewhere({ ...book, id: copy }, "epubcfi(/6/2!/4/2)");
    await devices.phone.goto("");
    await devices.phone
      .getByRole("button", { name: `Open ${book.title}` })
      .first()
      .click();
    await expect(devices.phone.getByRole("heading", { name: `Couldn't open “${book.title}”` })).toBeVisible();
  }

  it("says so, and deleting the converted copy opens the original", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    await devices.readElsewhere(book, "5", undefined, 60);
    const copy = await devices.convert(book);
    await loseFileOf(phone, copy);
    const deletes = deletesOf(phone);

    await openCopyFromHome(devices, book, copy);
    await expect(phone.getByText(NOT_ON_THE_SERVER)).toBeVisible();
    await expect(phone.getByText(IS_A_COPY)).toBeVisible();
    await expect(phone.getByText(NOT_FINISHED)).toHaveCount(0);
    await expect(phone.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(deletes, "nothing goes without a press").toEqual([]);

    await deleteButton(phone).click();
    await expect(question(phone)).toBeVisible();
    expect(deletes).toEqual([]);
    await question(phone).getByRole("button", { name: "Cancel" }).click();
    await expect(deleteButton(phone)).toBeFocused();
    expect(deletes).toEqual([]);

    await deleteButton(phone).click();
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(pageField(phone)).toHaveValue("5", { timeout: 20_000 });
    expect(deletes).toEqual([`/${book.id}/convert`]);
    expect(new URL(phone.url()).searchParams.get("book")).toBe(book.id);
    await phone.keyboard.press("Shift");
    await expect(convertButton(phone)).toBeVisible();

    await phone.goBack();
    await expect(phone.getByRole("button", { name: `Open ${book.title}` }).first()).toBeVisible();
  });

  it("says so when the copy is chosen in the popover, and by the copy's own address", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const copy = await devices.convert(book);
    await loseFileOf(phone, copy);
    await devices.openByAddress(book);

    await choose(phone, /^Switch to EPUB/);
    await expect(phone.getByText(IS_A_COPY)).toBeVisible();
    expect(new URL(phone.url()).searchParams.get("book")).toBe(copy);

    await deleteButton(phone).click();
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(pageField(phone)).toBeVisible({ timeout: 20_000 });
    expect(new URL(phone.url()).searchParams.get("book")).toBe(book.id);
    await expect(convertButton(phone)).toBeVisible();
  });

  it("says that a delete failed on the page itself, once", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const copy = await devices.convert(book);
    await loseFileOf(phone, copy);
    await phone.route("**/convert", (route) => route.abort());

    await openCopyFromHome(devices, book, copy);
    await deleteButton(phone).click();
    await question(phone).getByRole("button", { name: "Delete" }).click();
    await expect(phone.getByRole("alert").filter({ hasText: "Couldn't delete it. Try again." })).toBeVisible();
    await expect(phone.locator("[data-type=error]")).toHaveCount(0);
    expect((await devices.conversionOf(book)).convertedTo).toBe(copy);
  });

  it("offers no delete when the book isn't a converted copy, and opens once the file is back", async ({ devices }) => {
    const { phone } = devices;
    const book = await devices.upload("pdf");
    const fileComesBack = await loseFileOf(phone, book.id);

    await phone.goto(`read?book=${book.id}`);
    await expect(phone.getByText(NOT_ON_THE_SERVER)).toBeVisible();
    await expect(phone.getByRole("button", { name: /^Delete/ })).toHaveCount(0);

    await fileComesBack();
    await phone.getByRole("button", { name: "Try again" }).click();
    await expect(pageField(phone)).toBeVisible({ timeout: 20_000 });
  });

  for (const [why, answer] of [
    ["the server can't be reached", null],
    ["the server failed", { status: 500, json: { error: "It broke." } }],
    ["there is no such address", { status: 404, json: { error: "Not found." } }],
  ] as const) {
    it(`isn't what the page says when ${why}, and nothing can be deleted`, async ({ devices }) => {
      const { phone } = devices;
      const book = await devices.upload("pdf");
      const copy = await devices.convert(book);
      await phone.route(`**/library/${copy}/file`, (route) => (answer ? route.fulfill(answer) : route.abort()));

      await openCopyFromHome(devices, book, copy);
      await expect(phone.getByText(NOT_FINISHED)).toBeVisible();
      await expect(phone.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
    });
  }
});
