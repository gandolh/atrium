import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatBytes } from "./latex-paths";

describe("formatBytes", () => {
  it("reads bytes, KB and MB", () => {
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(1536), "1.5 KB");
    assert.equal(formatBytes(36 * 1024 * 1024), "36.0 MB");
  });

  it("switches from MB to GB at 1024 MB", () => {
    assert.equal(formatBytes(1024 * 1024 * 1024 - 1024 * 1024), "1023.0 MB");
    assert.equal(formatBytes(1024 * 1024 * 1024), "1.0 GB");
    assert.equal(formatBytes(1.5 * 1024 * 1024 * 1024), "1.5 GB");
  });
});
