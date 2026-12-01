import { readdir, readFile, mkdir, access } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(here, "../diagrams");
const outDir = resolve(here, "../static/diagrams");

function findArchify() {
  const candidates = [
    process.env.ARCHIFY_HOME,
    join(homedir(), ".claude", "skills", "archify"),
    join(homedir(), ".agents", "skills", "archify"),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(join(dir, "bin", "archify.mjs"))) return dir;
  }
  return undefined;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  const sources = (await readdir(srcDir)).filter((f) => f.endsWith(".json")).sort();
  if (sources.length === 0) {
    console.log("build-diagrams: no diagram sources — nothing to do");
    return;
  }

  const archify = findArchify();

  if (!archify) {
    const missing = [];
    for (const file of sources) {
      const name = file.replace(/\.json$/, "");
      try {
        await access(join(outDir, `${name}.html`));
      } catch {
        missing.push(name);
      }
    }
    const where = "ARCHIFY_HOME, ~/.claude/skills/archify, ~/.agents/skills/archify";
    if (missing.length > 0) {
      const msg =
        `build-diagrams: archify not found (looked in ${where}) and ` +
        `${missing.length} artifact(s) are missing: ${missing.join(", ")}.\n` +
        `  Install it with:  npx skills add tt-a1i/archify -g`;
      throw new Error(msg);
    }
    console.log(
      `build-diagrams: archify not installed — keeping the ${sources.length} committed artifact(s).\n` +
        `  (looked in ${where}; install with \`npx skills add tt-a1i/archify -g\` to regenerate)`,
    );
    if (process.env.DIAGRAMS_STRICT) throw new Error("DIAGRAMS_STRICT is set and archify is absent");
    return;
  }

  for (const file of sources) {
    const name = file.replace(/\.json$/, "");
    const srcPath = join(srcDir, file);
    const { diagram_type: type } = JSON.parse(await readFile(srcPath, "utf8"));
    if (!type) throw new Error(`${file}: no diagram_type`);

    await run(
      "node",
      [
        join(archify, "bin", "archify.mjs"),
        "deliver",
        type,
        srcPath,
        join(outDir, `${name}.html`),
        "--quality",
        "showcase",
        "--json",
      ],
      { cwd: archify, maxBuffer: 64 * 1024 * 1024 },
    );
    console.log(`  ✓ ${name} (${type})`);
  }
  console.log(`build-diagrams: delivered ${sources.length} diagram(s) → static/diagrams/`);
}

main().catch((err) => {
  console.error(err.stderr || err.message || err);
  process.exit(1);
});
