import assert from "node:assert/strict";
import { test } from "node:test";

import { lineTensor, TENSOR_HEIGHT, tensorWidths } from "./tensor";

test("the tensor is at least 320 wide, keeps the line's ratio, and resizes to 48 rows", () => {
  assert.deepEqual(tensorWidths(10, 48), { width: 320, resized: 10 });
  assert.deepEqual(tensorWidths(100, 20), { width: 320, resized: 240 });
  assert.deepEqual(tensorWidths(960, 48), { width: 960, resized: 960 });
  assert.deepEqual(tensorWidths(1000, 96), { width: 500, resized: 500 });
});

test("ink is -1, paper is 1, the padding is 0, and the three channels match", () => {
  const w = 200;
  const h = 96;
  const grey = new Uint8Array(w * h).map((_, i) => (i % w < w / 2 ? 0 : 255));
  const { data, width } = lineTensor(grey, w, h);
  const plane = TENSOR_HEIGHT * width;
  assert.equal(width, 320);
  assert.equal(data.length, 3 * plane);
  for (const y of [0, 23, 47]) {
    for (let c = 0; c < 3; c++) {
      assert.equal(data[c * plane + y * width], -1);
      assert.equal(data[c * plane + y * width + 99], 1);
      assert.equal(data[c * plane + y * width + 100], 0);
      assert.equal(data[c * plane + y * width + width - 1], 0);
    }
  }
});
