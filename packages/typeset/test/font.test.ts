import { test } from "node:test";
import assert from "node:assert/strict";
import { createFontHandle, createLatinModernProvider, scaleToPoints } from "../src/index.ts";
import type { FontHandle } from "../src/index.ts";
import { loadLatinModernBytes } from "../node/fonts.ts";

const BYTES = loadLatinModernBytes();
const fonts = createLatinModernProvider(BYTES);

function face(family: "serif" | "sans" | "mono", weight: "regular" | "bold", slant: "upright" | "italic"): FontHandle {
  const handle = fonts.get({ family, weight, slant });
  assert.ok(handle, `no handle for ${family}/${weight}/${slant}`);
  return handle;
}

const roman = face("serif", "regular", "upright");

function gid(handle: FontHandle, char: string): number {
  const ids = handle.glyphsForString(char);
  assert.equal(ids.length, 1, `expected one glyph for ${JSON.stringify(char)}`);
  return ids[0]!;
}

function widthFromRawMetrics(handle: FontHandle, glyphIds: readonly number[], size: number): number {
  let units = 0;
  for (let i = 0; i < glyphIds.length; i++) {
    units += handle.advanceWidth(glyphIds[i]!);
    if (i + 1 < glyphIds.length) units += handle.kern(glyphIds[i]!, glyphIds[i + 1]!);
  }
  return scaleToPoints(units, size, handle.unitsPerEm);
}

test("font: handle reports the face's own metrics", () => {
  assert.equal(roman.id, "lmroman10-regular");
  assert.equal(roman.postscriptName, "LMRoman10-Regular");
  assert.equal(roman.unitsPerEm, 1000);
  assert.equal(roman.data, BYTES["lmroman10-regular"]);
});

test("font: descent is positive-downwards on every face", () => {
  for (const family of ["serif", "sans", "mono"] as const) {
    for (const weight of ["regular", "bold"] as const) {
      for (const slant of ["upright", "italic"] as const) {
        const handle = face(family, weight, slant);
        assert.ok(handle.descent > 0, `${handle.id} descent ${handle.descent}`);
        assert.ok(handle.ascent > 0, `${handle.id} ascent ${handle.ascent}`);
      }
    }
  }
});

test("font: x-height and cap-height agree with the letters they are named for", () => {
  const xTop = roman.shape("x", 1000).height;
  const hTop = roman.shape("H", 1000).height;
  assert.equal(roman.xHeight, xTop);
  assert.equal(roman.capHeight, hTop);
  assert.ok(roman.xHeight < roman.capHeight);
  assert.ok(roman.capHeight < roman.ascent);
});

test("font: shaped width equals the width rebuilt from raw metrics", () => {
  for (const text of ["The quick brown fox", "office", "AV To Wa", "Typography, 1234."]) {
    for (const size of [10, 12, 17.28]) {
      const shaped = roman.shape(text, size);
      const ids = shaped.glyphs.map((glyph) => glyph.id);
      assert.ok(
        Math.abs(shaped.width - widthFromRawMetrics(roman, ids, size)) < 1e-9,
        `${JSON.stringify(text)}@${size}: shape() says ${shaped.width}`,
      );
    }
  }
});

test("font: width is the sum of the advances it hands back", () => {
  const shaped = roman.shape("The quick brown fox", 10);
  const summed = shaped.glyphs.reduce((total, glyph) => total + glyph.advance, 0);
  assert.equal(shaped.width, summed);
});

test("font: shaping is linear in size", () => {
  const ten = roman.shape("The quick brown fox", 10);
  const twenty = roman.shape("The quick brown fox", 20);
  assert.ok(Math.abs(twenty.width - ten.width * 2) < 1e-9);
  assert.ok(Math.abs(twenty.height - ten.height * 2) < 1e-9);
  assert.ok(Math.abs(twenty.depth - ten.depth * 2) < 1e-9);
});

test("font: measured reference run — Latin Modern Roman at 10 pt", () => {
  const shaped = roman.shape("The quick brown fox", 10);
  assert.equal(shaped.glyphs.length, 19);
  assert.equal(round(shaped.width), 90.31);
  assert.equal(round(shaped.height), 7.05);
  assert.equal(round(shaped.depth), 1.94);
});

test("font: height and depth follow the ink, not the font box", () => {
  const flat = roman.shape("nmx", 10);
  const moon = roman.shape("moon", 10);
  const gpqy = roman.shape("gpqy", 10);
  assert.equal(flat.depth, 0, "flat-bottomed letters sit on the baseline");
  assert.ok(moon.depth > 0 && moon.depth < 0.2, `optical overshoot, got ${moon.depth}`);
  assert.ok(gpqy.depth > 1, "a real descender is an order of magnitude deeper");
  assert.ok(roman.shape("h", 10).height > roman.shape("x", 10).height);
  const spaces = roman.shape("  ", 10);
  assert.equal(spaces.height, 0);
  assert.equal(spaces.depth, 0);
});

test("font: an empty string shapes to nothing", () => {
  assert.deepEqual(roman.shape("", 10), { glyphs: [], width: 0, height: 0, depth: 0 });
});

test("font: ligatures apply", () => {
  const ids = roman.glyphsForString("office");
  assert.equal(ids.length, 4);

  const separate = roman
    .glyphsForString("o")
    .concat(
      roman.glyphsForString("f"),
      roman.glyphsForString("f"),
      roman.glyphsForString("i"),
      roman.glyphsForString("c"),
      roman.glyphsForString("e"),
    );
  assert.equal(separate.length, 6);
  assert.notEqual(ids[1], separate[1], "the ligature must not be a plain 'f'");

  const fi = roman.glyphsForString("fi");
  assert.equal(fi.length, 1);
  assert.notEqual(fi[0], ids[1]);

  assert.ok(roman.shape("office", 10).width < widthFromRawMetrics(roman, separate, 10));
});

test("font: clusters point back into the source string", () => {
  assert.deepEqual(
    roman.shape("office", 10).glyphs.map((glyph) => glyph.cluster),
    [0, 1, 4, 5],
  );
  assert.deepEqual(
    roman.shape("a\u{1F600}b", 10).glyphs.map((glyph) => glyph.cluster),
    [0, 1, 3],
  );
  const text = "The quick brown fox jumps — ﬁnally — over 1½ lazy dogs.";
  let previous = -1;
  for (const glyph of roman.shape(text, 10).glyphs) {
    assert.ok(glyph.cluster >= previous, "clusters must be monotone");
    assert.ok(glyph.cluster < text.length, "cluster outside the source string");
    previous = glyph.cluster;
  }
});

test("font: a precomposed ligature character does not corrupt later clusters", () => {
  const handle = createFontHandle("probe", BYTES["lmroman10-regular"]!);
  assert.equal(handle.shape("ﬁ", 10).glyphs.length, 1);
  assert.deepEqual(
    handle.shape("afib", 10).glyphs.map((glyph) => glyph.cluster),
    [0, 1, 3],
  );
});

test("font: kerning applies and is negative for the classic pairs", () => {
  assert.ok(roman.kern(gid(roman, "A"), gid(roman, "V")) < 0);
  assert.ok(roman.kern(gid(roman, "T"), gid(roman, "o")) < 0);
  assert.equal(roman.kern(gid(roman, "A"), gid(roman, "B")), 0);
});

test("font: shape() folds the kern into the left glyph's advance", () => {
  const pair = roman.shape("AV", 10);
  const kern = roman.kern(gid(roman, "A"), gid(roman, "V"));
  assert.ok(kern < 0);
  const unkerned = scaleToPoints(
    roman.advanceWidth(gid(roman, "A")) + roman.advanceWidth(gid(roman, "V")),
    10,
    roman.unitsPerEm,
  );
  assert.ok(Math.abs(pair.width - (unkerned + scaleToPoints(kern, 10, roman.unitsPerEm))) < 1e-9);
  assert.ok(pair.width < unkerned, "AV must set tighter than A followed by V");
  assert.equal(
    round(pair.glyphs[0]!.advance),
    round(scaleToPoints(roman.advanceWidth(gid(roman, "A")) + kern, 10, roman.unitsPerEm)),
  );
});

test("font: kern() answers about the pair it was asked about", () => {
  const f = gid(roman, "f");
  const i = gid(roman, "i");
  const pair = roman.advanceWidth(f) + roman.kern(f, i) + roman.advanceWidth(i);
  const ligature = roman.advanceWidth(roman.glyphsForString("fi")[0]!);
  assert.notEqual(pair, ligature);
  assert.ok(Math.abs(roman.kern(f, i)) < roman.xHeight, "a kern is an adjustment, not a width");
});

test("font: an unmapped character shapes to .notdef, not to nothing", () => {
  const shaped = roman.shape("一", 10);
  assert.equal(shaped.glyphs.length, 1);
  assert.equal(shaped.glyphs[0]!.id, 0);
  assert.ok(shaped.glyphs[0]!.advance > 0, ".notdef still occupies space");
});

test("font: control characters are glyphs like any other", () => {
  const shaped = roman.shape("a\nb", 10);
  assert.equal(shaped.glyphs.length, 3);
  assert.equal(shaped.glyphs[1]!.id, 0);
  const space = roman.shape(" ", 10);
  assert.equal(space.glyphs.length, 1);
  assert.notEqual(space.glyphs[0]!.id, 0);
  assert.ok(space.glyphs[0]!.advance > 0);
});

test("font: typewriter faces are monospaced", () => {
  const mono = face("mono", "regular", "upright");
  const advances = new Set(mono.shape("Wil.", 10).glyphs.map((glyph) => round(glyph.advance)));
  assert.equal(advances.size, 1, `expected one advance, got ${[...advances].join(", ")}`);
});

function round(value: number): number {
  return Number(value.toFixed(3));
}
