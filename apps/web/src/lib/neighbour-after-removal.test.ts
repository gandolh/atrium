import assert from "node:assert/strict";
import { test } from "node:test";

import { neighbourAfterRemoval } from "./neighbour-after-removal";

test("the focus goes to the next item, to the one before the last, and nowhere from a list of one", () => {
  assert.equal(neighbourAfterRemoval(["a", "b", "c"], "a"), "b");
  assert.equal(neighbourAfterRemoval(["a", "b", "c"], "b"), "c");
  assert.equal(neighbourAfterRemoval(["a", "b", "c"], "c"), "b");
  assert.equal(neighbourAfterRemoval(["a"], "a"), null);
  assert.equal(neighbourAfterRemoval(["a", "b"], "gone"), null);
});
