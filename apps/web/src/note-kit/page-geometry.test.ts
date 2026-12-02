import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAGE_ASPECT, STROKE_VB, type NotePage, type Stroke, type TextBox } from "@ebook-reader/shared";

import { fitsLandscape, ruleLines } from "./page-geometry";

const FOOT = 1 / PAGE_ASPECT;

function page(strokes: Stroke[] = [], texts: TextBox[] = []): NotePage {
  return { strokes, texts, template: "blank", orientation: "portrait" };
}

function line(y: number, size = 0.007): Stroke {
  return {
    tool: "pen",
    color: "#000",
    size,
    points: [
      [0.1, y, 0.5],
      [0.9, y, 0.5],
    ],
  };
}

function box(y: number, text = "Hello", size = 0.03): TextBox {
  return { id: "t", x: 0.1, y, w: 0.4, text, size };
}

describe("fitsLandscape", () => {
  it("an empty page and writing in the top half fit", () => {
    assert.ok(fitsLandscape(page()));
    assert.ok(fitsLandscape(page([line(0.2), line(FOOT - 0.05)], [box(0.3)])));
  });

  it("a stroke point below the landscape foot does not fit", () => {
    assert.ok(!fitsLandscape(page([line(0.2), line(FOOT + 0.01)])));
    assert.ok(!fitsLandscape(page([line(1.2)])));
  });

  it("a stroke just above the foot still refuses when its width would cross it", () => {
    assert.ok(!fitsLandscape(page([line(FOOT - 0.003, 0.012)])));
    assert.ok(fitsLandscape(page([line(FOOT - 0.013, 0.012)])));
  });

  it("a text box refuses when its lines would end below the foot", () => {
    assert.ok(!fitsLandscape(page([], [box(FOOT + 0.01)])));
    assert.ok(!fitsLandscape(page([], [box(FOOT - 0.02)])), "one 0.03 line from 0.02 above the foot crosses it");
    assert.ok(!fitsLandscape(page([], [box(0.5, "one\ntwo\nthree\nfour\nfive\nsix")])));
    assert.ok(!fitsLandscape(page([], [box(0.6)]), () => 4), "the measured line count wins");
    assert.ok(fitsLandscape(page([], [box(0.6)])));
  });

  it("an empty text box never blocks", () => {
    assert.ok(fitsLandscape(page([], [box(1.3, "  ")])));
  });
});

describe("ruleLines", () => {
  it("rules the page's own height", () => {
    const portrait = ruleLines("ruled", PAGE_ASPECT).horizontal;
    const landscape = ruleLines("ruled", 1 / PAGE_ASPECT).horizontal;
    assert.ok((portrait.at(-1) ?? 0) > STROKE_VB, "a portrait page rules past its width");
    assert.ok((landscape.at(-1) ?? Infinity) < STROKE_VB / PAGE_ASPECT, "a landscape page stops at its own foot");
    assert.ok(landscape.length < portrait.length);
    assert.equal(ruleLines("grid", 1 / PAGE_ASPECT).vertical.length, ruleLines("grid", PAGE_ASPECT).vertical.length);
  });
});
