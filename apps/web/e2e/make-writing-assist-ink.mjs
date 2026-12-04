import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SENTENCES = {
  ro: [
    "Mâine am ședință la birou la ora nouă",
    "Cumpără pâine, lapte și brânză",
    "Întâlnire cu Ștefan despre buget",
    "Țara noastră are munți frumoși",
    "Să nu uit să plătesc factura",
    "Învățăm pentru examenul de joi",
  ],
  en: [
    "Call the dentist on Monday morning",
    "Buy milk, bread and two apples",
    "Review the draft before Friday",
    "The quick brown fox jumps over the lazy dog",
    "Meeting notes: budget, hiring, travel",
    "Remember to water the plants",
  ],
};
const WRITERS = ["trn_UJI_W06", "tst_UPV_W18"];
const MARKS = {
  ă: ["a", "breve"],
  Ă: ["A", "breve"],
  â: ["a", "circumflex"],
  Â: ["A", "circumflex"],
  î: ["i", "circumflex"],
  Î: ["I", "circumflex"],
  ș: ["s", "comma"],
  Ș: ["S", "comma"],
  ț: ["t", "comma"],
  Ț: ["T", "comma"],
};
const SOURCE =
  "Built from UJI Pen Characters (Version 2), UJIpenchars2, by F. Prat, M. J. Castro, D. Llorens, A. Marzal and " +
  "J. M. Vilar (Universitat Jaume I and Universidad Politécnica de Valencia), from the UCI Machine Learning " +
  "Repository, licensed CC BY 4.0. Changed: each line is assembled from one writer's -01 letter samples, the " +
  "Romanian breves, circumflexes and commas below are added as strokes, and the line is scaled to the page.";

function samples(text, writer) {
  const out = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const word = line.match(/^WORD (\S+) (\S+)$/);
    if (word) {
      current = word[2] === `${writer}-01` ? { char: word[1], strokes: [] } : null;
      if (current) out.set(current.char, current.strokes);
      continue;
    }
    const points = line.match(/^\s+POINTS \d+ # (.*)$/);
    if (current && points) {
      const values = points[1].trim().split(/\s+/).map(Number);
      const stroke = [];
      for (let i = 0; i + 1 < values.length; i += 2) stroke.push([values[i], values[i + 1]]);
      current.strokes.push(stroke);
    }
  }
  return out;
}

function box(strokes) {
  const xs = strokes.flat().map((p) => p[0]);
  const ys = strokes.flat().map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function letter(set, char) {
  const strokes = set.get(char);
  if (!strokes) throw new Error(`no sample for ${char}`);
  return strokes.map((stroke) => stroke.map((p) => [...p]));
}

function mark(kind, { x0, y0, x1, y1 }, xh) {
  const cx = (x0 + x1) / 2;
  const w = Math.max(x1 - x0, 0.5 * xh);
  if (kind === "breve") {
    return Array.from({ length: 9 }, (_, k) => {
      const t = -1 + k / 4;
      return [cx + t * 0.25 * w, y0 - 0.38 * xh + (1 - t * t) * 0.2 * xh];
    });
  }
  if (kind === "circumflex") {
    return [
      [cx - 0.25 * w, y0 - 0.1 * xh],
      [cx, y0 - 0.38 * xh],
      [cx + 0.25 * w, y0 - 0.1 * xh],
    ];
  }
  return [
    [cx, y1 + 0.12 * xh],
    [cx - 0.02 * w, y1 + 0.25 * xh],
    [cx - 0.12 * w, y1 + 0.38 * xh],
  ];
}

function writeLine(set, sentence) {
  const width = (c) => {
    const b = box(letter(set, c));
    return b.x1 - b.x0;
  };
  const height = (c) => {
    const b = box(letter(set, c));
    return b.y1 - b.y0;
  };
  const aw = median(["a", "e", "n", "o", "s"].map(width));
  const xh = median(["x", "o"].map(height));
  const strokes = [];
  let right = null;
  let space = false;
  for (const char of sentence) {
    if (char === " ") {
      space = true;
      continue;
    }
    const [base, kind] = MARKS[char] ?? [char, null];
    let shape = letter(set, base);
    if (char === "î" && shape.length > 1) {
      const meanY = (s) => s.reduce((sum, p) => sum + p[1], 0) / s.length;
      const dot = shape.reduce((top, s) => (meanY(s) < meanY(top) ? s : top));
      shape = shape.filter((s) => s !== dot);
    }
    const b = box(shape);
    const dx = right === null ? -b.x0 : right + 0.15 * aw + (space ? 0.6 * aw : 0) - b.x0;
    shape = shape.map((s) => s.map(([x, y]) => [x + dx, y]));
    const placed = { x0: b.x0 + dx, y0: b.y0, x1: b.x1 + dx, y1: b.y1 };
    strokes.push(...shape);
    if (kind) strokes.push(mark(kind, placed, xh));
    right = placed.x1;
    space = false;
  }
  const all = box(strokes);
  const scale = 0.9 / (all.x1 - all.x0);
  const fit = (n) => Math.round(n * 1e4) / 1e4;
  return {
    xHeight: fit(xh * scale),
    strokes: strokes.map((s) =>
      s
        .map(([x, y]) => `${fit(0.05 + (x - all.x0) * scale)} ${fit(0.1 + (y - all.y0) * scale)}`)
        .filter((point, i, list) => point !== list[i - 1])
        .join(" "),
    ),
  };
}

const [input, output = fileURLToPath(new URL("./writing-assist-ink.json", import.meta.url))] = process.argv.slice(2);
if (!input) throw new Error("usage: node make-writing-assist-ink.mjs <ujipenchars2.txt> [output.json]");
const text = readFileSync(input, "utf8");
const lines = [];
for (const writer of WRITERS) {
  const set = samples(text, writer);
  for (const [language, list] of Object.entries(SENTENCES)) {
    list.forEach((sentence, i) =>
      lines.push({ writer, language, n: i + 1, text: sentence, ...writeLine(set, sentence) }),
    );
  }
}
writeFileSync(output, `${JSON.stringify({ source: SOURCE, lines }, null, 2)}\n`);
