import assert from "node:assert/strict";
import { test } from "node:test";

import { decodeCtc } from "./decode";

function frames(classes: number, picks: readonly [number, number][]): Float32Array {
  const out = new Float32Array(picks.length * classes);
  picks.forEach(([k, p], t) => {
    for (let c = 0; c < classes; c++) out[t * classes + c] = c === k ? p : (1 - p) / (classes - 1);
  });
  return out;
}

test("decoding collapses repeats, drops blanks and averages the top probability of the non-blank frames", () => {
  const dictionary = ["a", "b", "c"];
  const picks: [number, number][] = [
    [1, 0.9],
    [1, 0.8],
    [0, 0.99],
    [1, 0.7],
    [2, 0.6],
    [2, 0.9],
    [4, 0.8],
    [3, 1],
    [0, 0.5],
  ];
  const reading = decodeCtc(frames(5, picks), picks.length, 5, dictionary);
  assert.equal(reading.text, "aab c");
  assert.ok(Math.abs(reading.confidence - (0.9 + 0.8 + 0.7 + 0.6 + 0.9 + 0.8 + 1) / 7) < 1e-6);
});

test("cedillas become commas below, the text is trimmed, and all blanks read as nothing", () => {
  const dictionary = ["ş", "ţ", "Ş", "Ţ"];
  const picks: [number, number][] = [
    [5, 0.9],
    [1, 0.9],
    [5, 0.9],
    [2, 0.9],
    [3, 0.9],
    [4, 0.9],
    [5, 0.9],
  ];
  assert.equal(decodeCtc(frames(6, picks), picks.length, 6, dictionary).text, "ș țȘȚ");
  assert.deepEqual(decodeCtc(frames(6, [[0, 0.9]]), 1, 6, dictionary), { text: "", confidence: 0 });
});
