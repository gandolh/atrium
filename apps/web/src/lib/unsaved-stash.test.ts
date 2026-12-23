import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { readStash, writeStash, type StashedSource } from "./unsaved-stash";

const OWNER = { accountId: "account", profileId: "profile", projectId: "project" };

/** Keeps `room` characters, keys included, and refuses what doesn't fit like a browser does. */
class SmallStorage {
  private readonly items = new Map<string, string>();
  private readonly room: number;

  constructor(room: number) {
    this.room = room;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    let used = key.length + value.length;
    for (const [other, kept] of this.items) if (other !== key) used += other.length + kept.length;
    if (used > this.room) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    this.items.set(key, value);
  }
}

function useStorage(room: number): void {
  Object.defineProperty(globalThis, "localStorage", { value: new SmallStorage(room), configurable: true });
}

function textsOf(copy: StashedSource | null | undefined): string[] {
  return copy ? [copy.text, ...textsOf(copy.before)] : [];
}

describe("the copy of unsaved LaTeX text", () => {
  beforeEach(() => useStorage(5_000_000));

  it("keeps the three copies before the newest one, and the oldest go", () => {
    for (const [i, text] of ["first", "second", "third", "fourth", "fifth"].entries()) {
      writeStash(OWNER, "main.tex", { text, at: i, before: readStash(OWNER, "main.tex") ?? undefined });
    }
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["fifth", "fourth", "third", "second"]);
  });

  it("keeps the newest text alone where there is no room for the older ones too", () => {
    useStorage(1000);
    const older = "o".repeat(700);
    writeStash(OWNER, "main.tex", { text: older, at: 1 });
    const newest = "n".repeat(700);
    writeStash(OWNER, "main.tex", { text: newest, at: 2, before: { text: older, at: 1 } });
    assert.deepEqual(readStash(OWNER, "main.tex"), { text: newest, at: 2, before: undefined });
  });

  it("leaves the last copy that fitted when the newest text doesn't fit either", () => {
    useStorage(1000);
    writeStash(OWNER, "main.tex", { text: "short", at: 1 });
    writeStash(OWNER, "main.tex", { text: "l".repeat(2000), at: 2 });
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["short"]);
  });
});
