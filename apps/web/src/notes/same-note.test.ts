import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NotePage } from "@ebook-reader/shared";
import { sameNote } from "./same-note";

const page = (text: string): NotePage => ({
  strokes: [{ tool: "pen", color: "#112233", size: 0.004, points: [[0.1, 0.2, 0.5]] }],
  texts: [{ id: "t1", x: 0.1, y: 0.1, w: 0.4, text, size: 0.03 }],
  template: "ruled",
  orientation: "portrait",
});

describe("sameNote", () => {
  it("sees through what the server does to a note: a trimmed title, a named blank one, fields in another order", () => {
    const [stroke] = page("milk").strokes;
    const reordered = {
      orientation: "portrait",
      template: "ruled",
      texts: [{ size: 0.03, text: "milk", w: 0.4, y: 0.1, x: 0.1, id: "t1" }],
      strokes: [{ points: stroke?.points ?? [], size: 0.004, color: "#112233", tool: "pen" }],
    } satisfies NotePage;
    assert.equal(
      sameNote({ title: " Shopping ", pages: [reordered] }, { title: "Shopping", pages: [page("milk")] }),
      true,
    );
    assert.equal(sameNote({ title: "  ", pages: [] }, { title: "Untitled note", pages: [] }), true);
  });

  it("takes a page from before orientations as an upright one", () => {
    const { orientation: _, ...old } = page("milk");
    assert.equal(sameNote({ title: "a", pages: [old as NotePage] }, { title: "a", pages: [page("milk")] }), true);
  });

  it("tells two notes apart by title, by one letter, by one point and by a page more", () => {
    const note = { title: "Shopping", pages: [page("milk")] };
    const moved = page("milk");
    moved.strokes = [{ tool: "pen", color: "#112233", size: 0.004, points: [[0.1, 0.21, 0.5]] }];
    assert.equal(sameNote(note, { ...note, title: "Shopping 2" }), false);
    assert.equal(sameNote(note, { ...note, pages: [page("milk!")] }), false);
    assert.equal(sameNote(note, { ...note, pages: [moved] }), false);
    assert.equal(sameNote(note, { ...note, pages: [page("milk"), page("milk")] }), false);
    assert.equal(sameNote({ ...note, pages: [page("milk"), page("milk")] }, note), false);
  });
});
