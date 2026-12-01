// falls through to GitHub.
const GITHUB_REPO = "https://github.com/gandolh/atrium";
const BRANCH = "main";
const OTHER_REPOS = {
  // 'sibling-dir': 'https://github.com/OWNER/sibling-repo',
};
// Links to a denied page fall through to its GitHub URL.
const DENY = new Set([]);

import { readFile, writeFile, mkdir, rm, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve, relative, basename, posix, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, "..");
const outDir = resolve(siteDir, "docs/wiki");

function findRepoRoot(from) {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(resolve(dir, "corpus"))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

const repoRoot = findRepoRoot(siteDir);
const corpus = repoRoot && resolve(repoRoot, "corpus");

async function discoverPages() {
  const pages = [];
  const wikiDir = resolve(corpus, "wiki");
  if (existsSync(wikiDir)) {
    const files = (await readdir(wikiDir)).filter((f) => f.endsWith(".md")).sort();
    for (const f of files) pages.push({ src: `wiki/${f}`, slug: basename(f, ".md") });
  }
  for (const root of ["status.md", "log.md"]) {
    const slug = basename(root, ".md");
    if (existsSync(resolve(corpus, root)) && !pages.some((p) => p.slug === slug)) {
      pages.push({ src: root, slug });
    }
  }
  return pages.filter((p) => !DENY.has(p.slug));
}

function splitFrontmatter(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { fm: {}, body: raw };
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) fm[kv[1]] = kv[2].trim();
  }
  return { fm, body: raw.slice(m[0].length) };
}

function extractTitle(body, fallback) {
  const m = /^#\s+(.+?)\s*$/m.exec(body);
  if (m && body.slice(0, m.index).trim() === "") {
    return { title: m[1].trim(), body: body.slice(m.index + m[0].length).replace(/^\r?\n/, "") };
  }
  return { title: fallback, body };
}

async function rewriteLinks(body, src, known, warnings) {
  const blocks = [];
  let fence = null;
  for (const line of body.split("\n")) {
    const open = /^\s*(`{3,}|~{3,})/.exec(line);
    const inCode = fence !== null || open !== null;
    if (open) fence = fence === null ? open[1][0] : open[1][0] === fence ? null : fence;
    const last = blocks.at(-1);
    if (last && last.code === inCode) last.lines.push(line);
    else blocks.push({ code: inCode, lines: [line] });
  }

  const out = [];
  for (const { code, lines } of blocks) {
    let text = lines.join("\n");
    if (!code) {
      const matches = [...text.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g)];
      for (const [whole, bang, label, target, title = ""] of matches) {
        const next = await rewriteTarget(target, src, known, bang === "!", warnings);
        if (next === null) text = text.replace(whole, label);
        else if (next !== target) text = text.replace(whole, `${bang}[${label}](${next}${title})`);
      }
    }
    out.push(text);
  }
  return out.join("\n");
}

async function rewriteTarget(target, src, known, isImage, warnings) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return target;
  const [pathPart, anchor] = target.split("#");
  const hash = anchor ? `#${anchor}` : "";
  const corpusRel = posix.normalize(posix.join(posix.dirname(src), decodeURI(pathPart)));

  if (!isImage && known.has(corpusRel)) return `./${known.get(corpusRel)}.md${hash}`;
  if (!GITHUB_REPO) return target;

  const abs = resolve(corpus, corpusRel);
  const repoRel = relative(repoRoot, abs).split(sep).join("/");
  if (repoRel.startsWith("..")) {
    const [sibling, ...rest] = relative(dirname(repoRoot), abs).split(sep);
    if (OTHER_REPOS[sibling] && !sibling.startsWith("..")) {
      return `${OTHER_REPOS[sibling]}/blob/${BRANCH}/${rest.join("/")}${hash}`;
    }
    warnings.push(`${src}: link leaves the repo, kept as text — ${target}`);
    return null;
  }
  let kind = "blob";
  try {
    if ((await stat(abs)).isDirectory()) kind = "tree";
  } catch {
    warnings.push(`${src}: link target does not exist — ${target}`);
  }
  if (isImage) return `${GITHUB_REPO}/raw/${BRANCH}/${repoRel}`;
  return `${GITHUB_REPO}/${kind}/${BRANCH}/${repoRel}${hash}`;
}

const yamlEscape = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

async function main() {
  if (!corpus) {
    console.error(`sync-corpus: no corpus/ above ${siteDir} — is this a corpus-flow project?`);
    process.exit(1);
  }
  const PAGES = await discoverPages();
  const known = new Map(PAGES.map((p) => [p.src, p.slug]));

  if (existsSync(outDir)) await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const warnings = [];
  for (const { src, slug } of PAGES) {
    const raw = await readFile(resolve(corpus, src), "utf8");
    const { fm, body: afterFm } = splitFrontmatter(raw);
    const fallbackTitle = slug.replace(/(^|-)([a-z])/g, (_, s, c) => (s ? " " : "") + c.toUpperCase());
    const { title, body } = extractTitle(afterFm, fallbackTitle);
    const description = (fm.summary || "").replace(/\s+/g, " ").slice(0, 160);
    const updated = fm.updated ? ` · updated ${fm.updated}` : "";

    const front = [
      "---",
      `title: ${yamlEscape(title)}`,
      description ? `description: ${yamlEscape(description)}` : null,
      "toc_max_heading_level: 3",
      "---",
      "",
      `:::note[Rendered from corpus/${src}${updated}]`,
      "This page is generated from the project corpus and rewritten on every docs build. Edit the source in `corpus/`, not here.",
      ":::",
      "",
    ]
      .filter((l) => l !== null)
      .join("\n");

    const rendered = await rewriteLinks(body, src, known, warnings);
    await writeFile(resolve(outDir, `${slug}.md`), front + rendered.trimStart(), "utf8");
  }
  for (const w of warnings) console.warn(`  ! ${w}`);
  console.log(`sync-corpus: wrote ${PAGES.length} page(s) → docs/wiki/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
