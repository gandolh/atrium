import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadFixture } from "./harness.ts";

const PACKAGE_ROOT = join(import.meta.dirname, "..");
const SRC_INDEX = join(PACKAGE_ROOT, "src", "index.ts");
const NODE_FONTS = join(PACKAGE_ROOT, "node", "fonts.ts");

function writeChildProgram(dir: string): string {
  const path = join(dir, "child.mjs");
  const source = `
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { compile, createLatinModernProvider } from ${JSON.stringify(SRC_INDEX)};
import { loadLatinModernBytes } from ${JSON.stringify(NODE_FONTS)};

const fonts = createLatinModernProvider(loadLatinModernBytes());
const projectDir = process.argv[2];
const entrypoint = process.argv[3];
const files = {};
for (const name of readdirSync(projectDir)) {
  files[name] = new Uint8Array(readFileSync(join(projectDir, name)));
}
const result = compile(files, entrypoint, { fonts });
if (result.pdf === null) {
  console.error("COMPILE_FAILED: " + JSON.stringify(result.diagnostics));
  process.exit(1);
}
process.stdout.write(Buffer.from(result.pdf).toString("base64"));
`;
  writeFileSync(path, source);
  return path;
}

function writeProject(dir: string, files: Record<string, Uint8Array>): void {
  for (const [name, bytes] of Object.entries(files)) {
    writeFileSync(join(dir, name), bytes);
  }
}

function compileInChildProcess(childPath: string, projectDir: string, entrypoint: string): string {
  return execFileSync(process.execPath, [childPath, projectDir, entrypoint], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

test("the same multi-file project compiles to byte-identical PDFs in two separate processes", () => {
  const fixture = loadFixture("structured");
  const work = mkdtempSync(join(tmpdir(), "typeset-determinism-"));
  const childPath = writeChildProgram(work);
  const projectDir = join(work, "project");
  mkdirSync(projectDir);
  writeProject(projectDir, fixture.files);

  const first = compileInChildProcess(childPath, projectDir, fixture.entrypoint);
  const second = compileInChildProcess(childPath, projectDir, fixture.entrypoint);

  assert.ok(first.length > 0, "the child process produced output");
  assert.equal(first, second, "byte-identical (as base64) across two separate node processes");
});

test("a plain single-file document is also byte-identical across separate processes", () => {
  const fixture = loadFixture("prose");
  const work = mkdtempSync(join(tmpdir(), "typeset-determinism-"));
  const childPath = writeChildProgram(work);
  const projectDir = join(work, "project");
  mkdirSync(projectDir);
  writeProject(projectDir, fixture.files);

  const first = compileInChildProcess(childPath, projectDir, fixture.entrypoint);
  const second = compileInChildProcess(childPath, projectDir, fixture.entrypoint);
  assert.equal(first, second);

  const bytes = Buffer.from(first, "base64");
  assert.match(bytes.subarray(0, 8).toString("latin1"), /^%PDF-1\.[0-9]/);
});

test("sanity: the harness actually detects a difference when there is one", () => {
  const work = mkdtempSync(join(tmpdir(), "typeset-determinism-"));
  const childPath = writeChildProgram(work);

  const dirA = join(work, "a");
  const dirB = join(work, "b");
  mkdirSync(dirA);
  mkdirSync(dirB);
  const enc = new TextEncoder();
  writeFileSync(
    join(dirA, "main.tex"),
    enc.encode("\\documentclass{article}\n\\begin{document}\nFirst document.\n\\end{document}\n"),
  );
  writeFileSync(
    join(dirB, "main.tex"),
    enc.encode(
      "\\documentclass{article}\n\\begin{document}\nA very different second document entirely.\n\\end{document}\n",
    ),
  );

  const outA = compileInChildProcess(childPath, dirA, "main.tex");
  const outB = compileInChildProcess(childPath, dirB, "main.tex");
  assert.notEqual(outA, outB);
});
