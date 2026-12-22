#!/usr/bin/env node
/**
 * The ESLint half of `npm run check:fast`: lints the JS and TS files changed against HEAD and the untracked ones,
 * and nothing else. The repo's script keeps its typecheck in front:
 * `npm run typecheck && node vendor/house-style/bin/check-fast.mjs`.
 * `--relative` makes a run from a folder inside the repo see that folder's own paths.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);
const files = [
  ...new Set([
    ...git("diff", "--name-only", "--relative", "HEAD"),
    ...git("ls-files", "--others", "--exclude-standard"),
  ]),
].filter((file) => /\.[cm]?[jt]sx?$/.test(file) && existsSync(file));
if (files.length === 0) process.exit(0);
const run = spawnSync("npx", ["eslint", "--no-warn-ignored", ...files], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
process.exit(run.status ?? 1);
