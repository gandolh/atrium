#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";

const USAGE = "usage: check-models.mjs [run | sync] [<skill>]";
const SKILLS = ".claude/skills";
const RECORD = "model.json";
const HOLDS = "holds";
const TODAY = /^[^.]+\.today(?:-[\w-]+)?\.cfg$/;
const TLC = {
  url: "https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar",
  sha256: "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88",
  cache: "node_modules/.cache/house-style/tla2tools-1.7.4.jar",
};
const AT_ONCE = 3;
const TIMEOUT_MS = 120_000;

function findRoot(start) {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return resolve(start);
  }
}

const lf = (file) => Buffer.from(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));

function blobId(file) {
  const bytes = lf(file);
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

function modelId(dir, runs) {
  const hash = createHash("sha256").update(JSON.stringify(runs));
  const files = readdirSync(dir).filter((name) => /\.(?:tla|cfg)$/.test(name));
  for (const name of files.sort()) hash.update(`\0${name}\0`).update(lf(join(dir, name)));
  return hash.digest("hex");
}

const isText = (value) => typeof value === "string" && value !== "";

function problemsIn(root, dir, record) {
  const out = [];
  if (!Array.isArray(record?.covers) || record.covers.length === 0 || !record.covers.every(isText))
    return ['"covers" lists the code files the models describe'];
  const runs = record.runs && typeof record.runs === "object" ? Object.entries(record.runs) : [];
  if (runs.length === 0 || !runs.every(([, expected]) => isText(expected)))
    return [`"runs" maps each .cfg file to "${HOLDS}" or to the rule it breaks`];
  for (const file of record.covers)
    if (!existsSync(join(root, file))) out.push(`${file} is gone: find where its code went`);
  for (const [config] of runs) {
    if (!existsSync(join(dir, config))) out.push(`${config} is missing`);
    if (!existsSync(join(dir, specOf(config)))) out.push(`${specOf(config)}, which ${config} checks, is missing`);
  }
  for (const spec of new Set(runs.map(([config]) => specOf(config)))) {
    if (!runs.some(([config]) => specOf(config) === spec && TODAY.test(config)))
      out.push(`no run of ${spec} describes the code as it is: name its config ${spec.replace(".tla", ".today.cfg")}`);
    if (!runs.some(([config, expected]) => specOf(config) === spec && expected !== HOLDS))
      out.push(`no run of ${spec} breaks a rule: add a config of a broken variant, or a pass proves nothing`);
  }
  return out;
}

const specOf = (config) => `${config.split(".")[0]}.tla`;

function findSkills(root, only) {
  const folder = join(root, SKILLS);
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => existsSync(join(folder, name, RECORD))) : [];
  if (only !== undefined && !names.includes(only)) throw new Error(`${SKILLS}/${only}/${RECORD} does not exist`);
  return names
    .filter((name) => only === undefined || name === only)
    .sort()
    .map((name) => {
      const dir = join(folder, name);
      let record;
      try {
        record = JSON.parse(readFileSync(join(dir, RECORD), "utf8"));
      } catch (error) {
        throw new Error(`${SKILLS}/${name}/${RECORD} is not valid JSON: ${error.message}`, { cause: error });
      }
      return { name, dir, record, problems: problemsIn(root, dir, record) };
    });
}

function lastCommitWith(root, blob, file) {
  const git = (...args) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8" }).stdout?.trim() ?? "";
  const touched = git("log", "--format=%h", `--find-object=${blob}`, "--", file).split("\n").filter(Boolean);
  return touched.find((commit) => git("rev-parse", `${commit}:${file}`) === blob);
}

function staleness(root, { dir, record }) {
  if (!record.confirmed) return ["never confirmed"];
  const out = [];
  for (const file of record.covers) {
    const before = record.confirmed.code?.[file];
    if (before === undefined) out.push(`${file} was never confirmed`);
    else if (before !== blobId(join(root, file))) {
      const commit = lastCommitWith(root, before, file);
      out.push(`${file} changed${commit ? `: git diff ${commit} -- ${file}` : ""}`);
    }
  }
  if (record.confirmed.model !== modelId(dir, record.runs)) out.push("the model or its expected results changed");
  return out;
}

async function findTlc(root) {
  if (process.env.TLA2TOOLS) return process.env.TLA2TOOLS;
  const jar = join(root, TLC.cache);
  if (existsSync(jar)) return jar;
  const help = `Download ${TLC.url} yourself and set TLA2TOOLS to its path.`;
  let bytes;
  try {
    const response = await fetch(TLC.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw new Error(`could not download TLC (${error.cause?.code ?? error.message}). ${help}`, { cause: error });
  }
  if (createHash("sha256").update(bytes).digest("hex") !== TLC.sha256)
    throw new Error(`the downloaded TLC does not match its checksum. ${help}`);
  mkdirSync(dirname(jar), { recursive: true });
  writeFileSync(`${jar}.${process.pid}`, bytes);
  renameSync(`${jar}.${process.pid}`, jar);
  return jar;
}

function verdictOf(code, output) {
  if (code === 0) return HOLDS;
  const rule = /(?:Invariant|Action property|property) (\S+) is violated/.exec(output)?.[1];
  if (rule) return rule;
  if (/Temporal properties were violated/.test(output)) return "temporal";
  if (/Deadlock reached/.test(output)) return "deadlock";
  return null;
}

function runTlc({ jar, dir, config, scratch }) {
  return new Promise((done, fail) => {
    // TLC writes files of fixed names into java.io.tmpdir, so two runs that share one break each other.
    const tmp = join(scratch, `${config}.tmp`);
    mkdirSync(tmp);
    const args = [`-Djava.io.tmpdir=${tmp}`, "-cp", jar, "tlc2.TLC", "-workers", "1", "-fp", "0", "-metadir", join(scratch, config)];
    const child = spawn(process.env.JAVA || "java", [...args, "-config", config, specOf(config)], {
      cwd: dir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      fail(new Error(`could not start Java 11 or later (${error.code}): install it, or set JAVA to its path`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done({
        verdict: late ? null : verdictOf(code, output),
        output: late ? "it ran past 120 s: use smaller constants" : output,
      });
    });
  });
}

const openFindings = ({ record }) =>
  Object.entries(record.runs).filter(([config, expected]) => TODAY.test(config) && expected !== HOLDS);

const says = (verdict) => (verdict === HOLDS ? "holds" : `breaks ${verdict}`);

async function runModels(jar, skill) {
  const scratch = mkdtempSync(join(tmpdir(), "check-models-"));
  const queue = Object.entries(skill.record.runs);
  const lines = new Map();
  let good = true;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [config, expected] = next;
      const { verdict, output } = await runTlc({ jar, dir: skill.dir, config, scratch });
      if (verdict === expected) lines.set(config, `ok    ${config} ${says(verdict)}, as recorded`);
      else {
        good = false;
        const got =
          verdict === null ? `did not finish: ${output.trim().split("\n").slice(-12).join("\n      ")}` : says(verdict);
        lines.set(config, `FAIL  ${config} ${got} (recorded: ${says(expected)})`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  for (const config of Object.keys(skill.record.runs)) console.log(`  ${lines.get(config)}`);
  return good;
}

function confirm(root, { dir, record }) {
  const code = Object.fromEntries(record.covers.map((file) => [file, blobId(join(root, file))]));
  const next = { ...record, confirmed: { code, model: modelId(dir, record.runs) } };
  const covers = `[${record.covers.map((file) => JSON.stringify(file)).join(", ")}]`;
  const text = JSON.stringify(next, null, 2);
  const oneLine = text.replace(/("covers": )\[[^\]]*\]/, (_, key) => key + covers);
  const fits = oneLine.split("\n").every((line) => !line.startsWith('  "covers"') || line.length <= 120);
  writeFileSync(join(dir, RECORD), `${fits ? oneLine : text}\n`);
}

async function main(args) {
  const mode = args[0] === "run" || args[0] === "sync" ? args[0] : "check";
  const rest = mode === "check" ? args : args.slice(1);
  if (rest.length > 1 || rest.some((arg) => arg.startsWith("-")) || (mode === "sync" && rest.length === 0)) {
    console.error(`${USAGE}\nsync needs the skill's name.`);
    return 2;
  }
  const root = findRoot(process.cwd());
  const skills = findSkills(root, rest[0]);
  if (skills.length === 0) {
    console.log(`check-models: no ${SKILLS}/*/${RECORD}, nothing to check`);
    return 0;
  }
  const jar = mode === "check" ? null : await findTlc(root);
  let failed = 0;
  for (const skill of skills) {
    const where = relative(root, skill.dir).split("\\").join("/");
    const problems = skill.problems.length > 0 || mode !== "check" ? skill.problems : staleness(root, skill);
    if (problems.length > 0) {
      failed++;
      console.log(`FAIL  ${skill.name}`);
      for (const problem of problems) console.log(`      ${problem}`);
      if (skill.problems.length === 0)
        console.log(`      Follow ${where}/SKILL.md, then: check-models.mjs sync ${skill.name}`);
      continue;
    }
    if (mode === "check") {
      console.log(`ok    ${skill.name}`);
      for (const [config, rule] of openFindings(skill))
        console.log(`      open finding: the code breaks ${rule} (${config})`);
      continue;
    }
    console.log(skill.name);
    if (!(await runModels(jar, skill))) failed++;
    else if (mode === "sync") {
      confirm(root, skill);
      console.log(`  confirmed: ${where}/${RECORD}`);
    }
  }
  console.log(failed === 0 ? "check-models: clean" : `check-models: ${failed} skill(s) failed`);
  return failed === 0 ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`check-models: ${error.message}`);
  process.exitCode = 2;
}
