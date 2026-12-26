import type { Page } from "@playwright/test";

import { pageField, type Book } from "./devices";
import { expect } from "./fixtures";

const ROOM_MS = 900;

/**
 * Opens a book by its address while the browser's clock stands still and is moved by hand, so a slow machine changes
 * nothing. The reader waits for the server until 100 ms before the limit, and goes on without it once that has passed.
 *
 * With a server that says nothing at all the reader has no title for the book while it waits. Where only the file is
 * silent it has one, and `isFileAsked` says when the file is asked for: the answers before it take real time, and the
 * clock isn't moved until then.
 */
export async function expectToWaitFor(
  phone: Page,
  book: Book,
  limitMs: number,
  isFileAsked?: () => boolean,
): Promise<void> {
  await openOnAStoppedClock(phone, book, isFileAsked);
  await phone.clock.runFor(limitMs - 200);
  for (let i = 0; i < 10; i++) await moveTheClock(phone);
  const sign = isFileAsked ? waitingLine(phone) : phone.getByRole("heading", { name: "Opening your book…" });
  await expect(sign, "it still waits, 100 ms before the limit").toBeVisible();
  await phone.clock.runFor(100);
  await expectToGoOnWithin(phone, ROOM_MS);
}

/** The same for an opening that needn't wait until the limit. */
export async function expectToWaitAtMost(phone: Page, book: Book, limitMs: number): Promise<void> {
  await openOnAStoppedClock(phone, book);
  await expectToGoOnWithin(phone, limitMs + ROOM_MS);
}

function waitingLine(phone: Page) {
  return phone.getByText("Fetching from your library…");
}

/** Every limit of the reader's page counts from its first request, which is the list. */
async function openOnAStoppedClock(phone: Page, book: Book, isFileAsked = () => true): Promise<void> {
  await phone.clock.install();
  await phone.clock.pauseAt((await phone.evaluate(() => Date.now())) + 1000);
  let isListAsked = false;
  phone.on("request", (request) => (isListAsked ||= new URL(request.url()).pathname.endsWith("/library")));
  await phone.goto(`read?book=${book.id}`);
  // An answer is taken on the next tick of the clock.
  await expect(async () => {
    if (!isListAsked || !isFileAsked()) await phone.clock.runFor(10);
    expect(isListAsked && isFileAsked()).toBe(true);
  }, "what the reader waits for is asked for").toPass({ intervals: [1000], timeout: 20_000 });
  await expect(waitingLine(phone)).toBeVisible();
}

async function expectToGoOnWithin(phone: Page, ms: number): Promise<void> {
  const line = waitingLine(phone);
  for (let moved = 0; moved < ms && (await line.isVisible()); moved += 10) await moveTheClock(phone);
  expect(await line.isVisible(), "it waits no longer than the limit").toBe(false);
  await phone.clock.resume();
  await expect(pageField(phone)).toBeVisible({ timeout: 20_000 });
}

/** A small step and a real moment after it: what the clock sets off goes on in real time. */
async function moveTheClock(phone: Page): Promise<void> {
  await phone.clock.runFor(10);
  await phone.waitForTimeout(100);
}
