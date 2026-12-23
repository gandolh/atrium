import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { adoptStash, clearStash, readStash, writeStash, type StashedSource } from "./unsaved-stash";

const OWNER = { accountId: "account", profileId: "profile", projectId: "project" };

/** Keeps `room` characters, keys included, and refuses what doesn't fit like a browser does. */
class SmallStorage {
  private readonly items = new Map<string, string>();
  private readonly room: number;

  constructor(room: number) {
    this.room = room;
  }

  get length(): number {
    return this.items.size;
  }

  key(i: number): string | null {
    return [...this.items.keys()][i] ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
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
      writeStash(OWNER, "main.tex", "tab", { text, at: i, before: readStash(OWNER, "main.tex") ?? undefined });
    }
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["fifth", "fourth", "third", "second"]);
  });

  it("keeps the newest text alone where there is no room for the older ones too", () => {
    useStorage(1000);
    const older = "o".repeat(700);
    writeStash(OWNER, "main.tex", "tab", { text: older, at: 1 });
    const newest = "n".repeat(700);
    writeStash(OWNER, "main.tex", "tab", { text: newest, at: 2, before: { text: older, at: 1 } });
    assert.deepEqual(readStash(OWNER, "main.tex"), { text: newest, at: 2, before: undefined });
  });

  it("leaves the last copy that fitted when the newest text doesn't fit either", () => {
    useStorage(1000);
    writeStash(OWNER, "main.tex", "tab", { text: "short", at: 1 });
    writeStash(OWNER, "main.tex", "tab", { text: "l".repeat(2000), at: 2 });
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["short"]);
  });

  it("isn't touched by a second tab that saves the same file", () => {
    writeStash(OWNER, "main.tex", "first tab", { text: "refused in the first tab", at: 1 });
    writeStash(OWNER, "main.tex", "second tab", { text: "typed in the second", at: 2 });
    clearStash(OWNER, "main.tex", "second tab");
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["refused in the first tab"]);
  });

  it("is offered from every tab, the newest first and each text once", () => {
    const shared = { text: "shared", at: 1 };
    localStorage.setItem('atrium.latex-unsaved:["account","profile","project","main.tex"]', JSON.stringify(shared));
    writeStash(OWNER, "main.tex", "first tab", { text: "older", at: 2, before: shared });
    writeStash(OWNER, "main.tex", "second tab", { text: "newer", at: 3, before: shared });
    writeStash(OWNER, "main.tex.bak", "first tab", { text: "another file", at: 4 });
    const copies = readStash(OWNER, "main.tex");
    assert.deepEqual(textsOf(copies), ["newer", "shared", "older"]);

    adoptStash(OWNER, "main.tex", "third tab", copies ?? undefined);
    assert.equal(localStorage.length, 2);
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["newer", "shared", "older"]);
  });

  it("stays with the tabs that wrote it where there is no room to take it over", () => {
    useStorage(1000);
    writeStash(OWNER, "main.tex", "first tab", { text: "o".repeat(700), at: 1 });
    adoptStash(OWNER, "main.tex", "second tab", readStash(OWNER, "main.tex") ?? undefined);
    assert.deepEqual(textsOf(readStash(OWNER, "main.tex")), ["o".repeat(700)]);
  });

  it("says which text was on the server until it was replaced", () => {
    const replaced = { text: "from the phone", at: 1, replaced: true };
    writeStash(OWNER, "main.tex", "tab", { text: "mine", at: 2, before: replaced });
    const copy = readStash(OWNER, "main.tex");
    assert.deepEqual([copy?.replaced, copy?.before?.replaced], [undefined, true]);
  });
});
