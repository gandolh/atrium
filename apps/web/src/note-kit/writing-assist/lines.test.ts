import assert from "node:assert/strict";
import { test } from "node:test";
import type { StrokePoint } from "@ebook-reader/shared";

import { LINE_HEIGHT_PX, lineLayout, splitLines } from "./lines";

function stroke(x: number, top: number, bottom: number, width = 0.02): { points: StrokePoint[] } {
  return {
    points: [
      [x, top, 0.5],
      [x + width / 2, bottom, 0.5],
      [x + width, top, 0.5],
    ],
  };
}

test("two written lines with i-dots, a breve and a ș comma split into exactly two lines", () => {
  const m = stroke(0.1, 0.1, 0.13);
  const a = stroke(0.13, 0.1, 0.13);
  const breve = stroke(0.13, 0.085, 0.095);
  const i1 = stroke(0.16, 0.1, 0.13, 0.004);
  const dot1 = stroke(0.16, 0.09, 0.093, 0.003);
  const s = stroke(0.1, 0.2, 0.23);
  const comma = stroke(0.105, 0.235, 0.245, 0.006);
  const i2 = stroke(0.13, 0.2, 0.23, 0.004);
  const dot2 = stroke(0.13, 0.19, 0.193, 0.003);

  const lines = splitLines([m, a, breve, i1, dot1, s, comma, i2, dot2]);

  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], [m, a, breve, i1, dot1]);
  assert.deepEqual(lines[1], [s, comma, i2, dot2]);
  assert.ok(lines[0]?.[2] === breve && lines[1]?.[1] === comma, "the strokes are the same objects");
});

test("overlapping strokes stay one line, and an empty group has no lines", () => {
  const tall = stroke(0.1, 0.08, 0.14);
  const short = stroke(0.14, 0.1, 0.13);
  assert.deepEqual(splitLines([tall, short]), [[tall, short]]);
  assert.deepEqual(splitLines([]), []);
});

test("a line is laid out at 40 px for its median stroke box, with the margins on every side", () => {
  const strokes = [stroke(0.1, 0.1, 0.12), stroke(0.13, 0.1, 0.12), stroke(0.16, 0.08, 0.12)];
  const layout = lineLayout(strokes);
  assert.ok(Math.abs(layout.scale - LINE_HEIGHT_PX / 0.02) < 1e-6, "the median box, 0.02, becomes 40 px");
  const band = (0.12 - 0.08) * layout.scale;
  assert.ok(Math.abs(layout.margin - (6 + 0.05 * band)) < 1e-9);
  assert.equal(layout.height, Math.ceil(band + 2 * layout.margin));
  assert.equal(layout.width, Math.ceil((0.18 - 0.1) * layout.scale + 2 * layout.margin));
});
