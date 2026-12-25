#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import {
  closingBracket,
  codeFiles,
  createReport,
  describeRoots,
  globRegex,
  insideRoot,
  isTestFile,
  lineIndex,
  loadConventions,
  maskSource,
  parseArgs,
  run,
  splitArguments,
  walk,
} from "./conventions.mjs";

const NAME = "check-base-ui";
const DEFAULT_VERSION = "1.9.0";
const USAGE = "usage: node vendor/house-style/bin/check-base-ui.mjs [--warn-only] [--version <x.y.z>] [repo-root]";

const STYLESHEET_FILE = /\.(css|scss|sass|less)$/;
const PACKAGE = "@base-ui/react";

function main() {
  const args = parseArgs(process.argv.slice(2), { usage: USAGE, takesVersion: true, defaultVersion: DEFAULT_VERSION });
  const repo = args.repo;
  const conventions = loadConventions(repo);
  describeRoots(NAME, conventions, ["web"]);
  const report = createReport({
    name: NAME,
    check: "base-ui",
    repo,
    conventions,
    warnOnly: args.warnOnly,
  });
  const roots = conventions.roots.web;
  if (roots.length === 0) console.log(`${NAME}: no web root, so there is nothing to check.`);

  checkPins(repo, roots, args.version, report);
  for (const root of roots) checkStylesheets(repo, root, conventions.stylesheet, report);

  const ui = conventions.ui.map(globRegex);
  for (const file of codeFiles(repo, roots)) {
    const inUi = roots.some((root) => contains(root, file) && ui.some((regex) => regex.test(insideRoot(root, file))));
    checkSource(repo, file, { inUi, uiNames: conventions.ui, test: isTestFile(file) }, report);
  }
  return report.finish();
}

function contains(root, file) {
  return root === "." || file.startsWith(`${root}/`);
}

function checkPins(repo, roots, version, report) {
  const seen = new Set();
  for (const root of roots) {
    for (let dir = resolve(repo, root); ; dir = dirname(dir)) {
      const manifest = join(dir, "package.json");
      const file = relative(repo, manifest).split(sep).join("/");
      if (existsSync(manifest) && !seen.has(file)) {
        seen.add(file);
        checkManifest(repo, file, version, report);
      }
      if (dir === repo || dirname(dir) === dir) break;
    }
  }
}

function checkManifest(repo, file, version, report) {
  const text = readFileSync(join(repo, file), "utf8");
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return;
  }
  const lines = text.split("\n");
  for (const field of ["dependencies", "devDependencies"]) {
    const spec = json[field]?.[PACKAGE];
    if (spec === undefined || spec === version) continue;
    const index = lines.findIndex((line) => line.includes(`"${PACKAGE}"`));
    const exact = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(spec);
    report.add({
      file,
      line: index + 1 || 1,
      rule: 1,
      message: exact
        ? `${field} pins ${PACKAGE} ${spec}; the estate is on ${version}`
        : `${field} has ${PACKAGE} "${spec}"; pin it exactly: "${version}"`,
    });
  }
}

function checkStylesheets(repo, root, stylesheet, report) {
  const one = root === "." ? stylesheet : `${root}/${stylesheet}`;
  const others = walk(repo, root).filter((file) => STYLESHEET_FILE.test(file) && file !== one);
  const loneOther =
    !existsSync(join(repo, one)) && others.filter((file) => !/\.module\.[a-z]+$/.test(file)).length === 1;
  for (const file of others) {
    const isModule = /\.module\.[a-z]+$/.test(file);
    const where = root === "." ? file : file.slice(root.length + 1);
    report.add({
      file,
      rule: 5,
      message: isModule
        ? `a CSS module: style the parts with Tailwind utilities, and keep the one stylesheet ${one}`
        : `a stylesheet other than ${one}: move its rules into utilities, or into that one stylesheet${
            loneOther
              ? `; if this is the one stylesheet, declare it with "stylesheet": "${where}" in conventions.json`
              : ""
          }`,
    });
  }
  if (existsSync(join(repo, one))) {
    const css = readFileSync(join(repo, one), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    if (!/@import\s+(?:url\(\s*)?["']tailwindcss(?:\/[^"']*)?["']/.test(css)) {
      report.add({ file: one, rule: 5, message: `the one stylesheet has no @import "tailwindcss"` });
    }
  }
}

const IMPORT = /\b(from|import|require)\s*\(?\s*(["'])(@base-ui\/react(?:\/[^"'\n]*)?)\2/g;
const ARBITRARY_COLOUR =
  /(?<![\w-])(?:[\w-]+:)*!?-?[a-z][a-z0-9-]*-\[(?:#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\()[^\]\s]*\]?/g;
const BARE_THEME_CALL = /\b(?:getItem|setItem)\s*\(\s*(["'`])theme\1/g;
const BARE_THEME_KEY = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*KEY|KEY)\b\s*(?::[^=;]+)?=\s*(["'`])theme\2/gi;
const LEGACY_FUNCTION =
  /\b(?:function\s*\*?\s*([\w$]*legacy[\w$]*)|(?:const|let|var)\s+([\w$]*legacy[\w$]*)\s*(?::[^=]+)?=)/gi;
const TRIGGER = /<((?:[A-Za-z_$][\w$]*\.)*[A-Za-z_$][\w$]*)\.Trigger(?=[\s/>])/g;

function checkSource(repo, file, { inUi, uiNames, test }, report) {
  const text = readFileSync(join(repo, file), "utf8");
  const { code, bare } = maskSource(text);
  const lineOf = lineIndex(text);

  for (const match of code.matchAll(IMPORT)) {
    if (bare.slice(match.index, match.index + match[1].length) !== match[1]) continue;
    const specifier = match[3];
    const line = lineOf(match.index + match[0].indexOf(specifier));
    if (specifier === PACKAGE) {
      report.add({
        file,
        line,
        rule: 2,
        message: `imports the ${PACKAGE} root: import the part's subpath, such as ${PACKAGE}/dialog`,
      });
    }
    if (!inUi && !test) {
      report.add({
        file,
        line,
        rule: 3,
        message: `imports ${specifier} outside a ui folder (${uiNames.join(", ")}): use or add the wrapper there`,
      });
    }
  }
  if (test) return;

  for (const match of code.matchAll(ARBITRARY_COLOUR)) {
    report.add({
      file,
      line: lineOf(match.index),
      rule: 6,
      message: `${match[0]} is an arbitrary colour: use a colour token from @theme (bg-surface, text-ink)`,
    });
  }

  const icons = iconImports(code);
  for (const match of bare.matchAll(TRIGGER)) {
    const tag = openingTag(bare, match.index + match[0].length);
    if (tag === null) continue;
    const line = lineOf(match.index);
    const name = `${match[1]}.Trigger`;
    if (tag.render !== null) {
      const wrapper = /<(span|div)\b(?:[^>]*[^/>])?>\s*\{/.exec(tag.render);
      if (wrapper) {
        report.add({
          file,
          line,
          rule: 9,
          severity: "warning",
          message: `<${name}>'s render wraps its content in a <${wrapper[1]}>, so a button passed in nests inside the trigger: render that element instead`,
        });
      }
      continue;
    }
    if (tag.selfClosing) continue;
    const child = firstChild(bare, tag.end);
    if (child !== null && /^[A-Z]/.test(child) && !child.startsWith(`${match[1]}.`) && !isIcon(child, icons)) {
      report.add({
        file,
        line,
        rule: 9,
        severity: "warning",
        message: `<${name}> has <${child}> as its first child: pass it as render={<${child} … />}, or the trigger's button wraps it`,
      });
    }
  }

  for (const root of selectRoots(code)) {
    for (const match of bare.matchAll(root)) {
      const tag = openingTag(bare, match.index + match[0].length);
      if (tag === null || tag.spread || /(?:^|\s)items\s*=/.test(tag.top)) continue;
      report.add({
        file,
        line: lineOf(match.index),
        rule: 10,
        severity: "warning",
        message: `<${match[1]}.Root> has no items: without them the trigger shows the raw value, not its label`,
      });
    }
  }

  const legacy = legacyBodies(code);
  const bareTheme = (index, message) => {
    if (legacy.some(([from, to]) => index >= from && index < to)) return;
    report.add({ file, line: lineOf(index), rule: 14, message });
  };
  const MESSAGE = 'a bare "theme" storage key is shared by every app on the domain; use "<app>.theme"';
  for (const match of code.matchAll(BARE_THEME_CALL)) bareTheme(match.index, MESSAGE);
  for (const match of code.matchAll(BARE_THEME_KEY)) {
    if (/legacy/i.test(match[1])) continue;
    bareTheme(match.index, MESSAGE);
  }

  for (const { index, message } of hiddenFocusRings(code, bare)) {
    report.add({ file, line: lineOf(index), rule: 18, message });
  }

  const dialogs = [...bare.matchAll(/(?<![\w$.])(?:(window|globalThis|self)\s*\.\s*)?(confirm|alert|prompt)\s*\(/g)];
  const local = dialogs.length > 0 ? localDialogNames(bare) : new Set();
  for (const match of dialogs) {
    const owner = match[1];
    const name = match[2];
    if (owner === undefined) {
      if (local.has(name) || /\bfunction\s*\*?\s*$/.test(bare.slice(Math.max(0, match.index - 20), match.index)))
        continue;
      const open = match.index + match[0].length - 1;
      const close = closingBracket(bare, open);
      const opensBody = close !== -1 && /^\s*[{:]/.test(bare.slice(close, close + 40));
      if (opensBody && (inMemberPlace(bare, match.index) || followsProse(bare, match.index))) continue;
    }
    report.add({
      file,
      line: lineOf(match.index),
      rule: 11,
      message: `${owner ? `${owner}.` : ""}${name}() is a native dialog: use the confirm pattern (an AlertDialog) or an inline message`,
    });
  }
}

const CLASS_GROUP = /(?<![\w$.])(?:cn|clsx|cva)\s*(\()|\bclassName\s*=\s*(\{)/g;
const STRING_OPENER = new Set(['"', "'", "`", "}"]);
const OUTLINE_RESET = new Set(["outline-none", "outline-hidden"]);
const OUTLINE_STYLE = new Set(["outline-solid", "outline-dashed", "outline-dotted", "outline-double"]);
const OUTLINE_WIDTH =
  /^outline(?:-(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*|\[(?:length:[^\]]+|\d[\d.]*(?:px|rem|em)?)\]|\(length:[^)]+\)))?$/;
const OTHER_ELEMENT =
  /^(?:before|after|placeholder|file|marker|selection|backdrop|first-letter|first-line|details-content|\*|\*\*)$|^\[.*(?:_|>|\+|~|::)/;

function hiddenFocusRings(code, bare) {
  const tokens = classTokens(code, bare);
  if (!tokens.some((token) => OUTLINE_RESET.has(token.utility))) return [];
  const groups = new Map();
  for (const token of tokens) {
    const key = `literal:${token.literal}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(token);
  }
  for (const match of bare.matchAll(CLASS_GROUP)) {
    const open = match.index + match[0].length - 1;
    const close = closingBracket(bare, open);
    const end = close === -1 ? bare.length : close;
    groups.set(
      `span:${open}`,
      tokens.filter((token) => token.index > open && token.index < end),
    );
  }
  const found = new Map();
  for (const group of groups.values()) {
    const resets = group.filter((token) => OUTLINE_RESET.has(token.utility) && token.sameElement);
    if (resets.length === 0) continue;
    const styled = new Set(group.filter((token) => OUTLINE_STYLE.has(token.utility)).map((token) => token.variants));
    const width = group.find(
      (token) => token.sameElement && token.focus && OUTLINE_WIDTH.test(token.utility) && !styled.has(token.variants),
    );
    if (width === undefined) continue;
    for (const reset of resets) {
      if (found.has(reset.index)) continue;
      found.set(reset.index, {
        index: reset.index,
        message: `${reset.text} hides the ${width.text} ring, which takes its outline style, none: delete ${reset.text}`,
      });
    }
  }
  return [...found.values()];
}

function classTokens(code, bare) {
  const tokens = [];
  let i = 0;
  while (i < code.length) {
    if (code[i] === bare[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i < code.length && code[i] !== bare[i]) i++;
    let opener = start - 1;
    while (opener >= 0 && /\s/.test(bare[opener])) opener--;
    if (opener < 0 || !STRING_OPENER.has(bare[opener])) continue;
    tokens.push({ index: start, literal: opener, ...parseClass(code.slice(start, i)) });
  }
  return tokens;
}

function parseClass(text) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === ":" && depth === 0) {
      parts.push(text.slice(from, k));
      from = k + 1;
    }
  }
  const variants = parts.filter((part) => part !== "");
  return {
    text,
    utility: text.slice(from).replace(/^!|!$/g, ""),
    variants: [...variants].sort().join(":"),
    focus: variants.some((variant) => /focus/.test(variant) && !variant.startsWith("not-")),
    sameElement: !variants.some((variant) => OTHER_ELEMENT.test(variant)),
  };
}

function legacyBodies(code) {
  const ranges = [];
  for (const match of code.matchAll(LEGACY_FUNCTION)) {
    const start = match.index + match[0].length;
    const brace = code.indexOf("{", start);
    const semicolon = code.indexOf(";", start);
    const isBody = match[1] !== undefined || (brace !== -1 && (semicolon === -1 || brace < semicolon));
    let end;
    if (isBody && brace !== -1) {
      const close = closingBracket(code, brace);
      end = close === -1 ? code.length : close;
    } else end = semicolon === -1 ? code.length : semicolon;
    ranges.push([match.index, end]);
  }
  return ranges;
}

function openingTag(bare, start) {
  let depth = 0;
  let top = "";
  for (let i = start; i < bare.length; i++) {
    const c = bare[i];
    if (c === "{") {
      if (depth === 0 && bare.startsWith("{...", i)) top += " {...";
      depth++;
    } else if (c === "}") depth--;
    else if (depth === 0 && c === "/" && bare[i + 1] === ">") return finish(i + 2, true);
    else if (depth === 0 && c === ">") return finish(i + 1, false);
    else if (depth === 0) top += c;
    if (depth < 0) return null;
  }
  return null;

  function finish(end, selfClosing) {
    const attributes = bare.slice(start, end);
    let render = null;
    const at = /(?:^|\s)render\s*=\s*/.exec(top);
    if (at) {
      const from = attributes.search(/(?:^|\s)render\s*=\s*\{/);
      if (from !== -1) {
        const open = attributes.indexOf("{", from);
        const close = closingBracket(attributes, open);
        render = attributes.slice(open, close === -1 ? undefined : close);
      } else render = "";
    }
    return { top, render, spread: top.includes("{..."), selfClosing, end };
  }
}

function firstChild(bare, from) {
  let i = from;
  for (;;) {
    while (i < bare.length && /\s/.test(bare[i])) i++;
    if (bare[i] === "{") {
      const close = closingBracket(bare, i);
      if (close !== -1 && bare.slice(i + 1, close - 1).trim() === "") {
        i = close;
        continue;
      }
      return null;
    }
    const match = /^<([A-Za-z_$][\w$.]*)/.exec(bare.slice(i, i + 200));
    return match ? match[1] : null;
  }
}

const ICON_PACKAGE =
  /^(?:lucide-react|react-icons(?:\/[\w-]+)?|@phosphor-icons\/react(?:\/[\w-]+)?|@heroicons\/react(?:\/[\w/-]+)?|@tabler\/icons-react|@radix-ui\/react-icons)$/;

function iconImports(code) {
  const names = new Set();
  const namespaces = new Set();
  for (const match of code.matchAll(
    /import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([\w$]+))?\s*from\s*["']([^"']+)["']/g,
  )) {
    const [, fallback, named, namespace, source] = match;
    if (!ICON_PACKAGE.test(source)) continue;
    if (fallback) names.add(fallback);
    if (namespace) namespaces.add(namespace);
    for (const spec of (named ?? "").split(",")) {
      const name = /^\s*(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(spec);
      if (name) names.add(name[2] ?? name[1]);
    }
  }
  return { names, namespaces };
}

function isIcon(child, { names, namespaces }) {
  if (names.has(child) || /(?:^|\.)[\w$]*Icon$/.test(child)) return true;
  const dot = child.indexOf(".");
  return dot !== -1 && namespaces.has(child.slice(0, dot));
}

function selectRoots(code) {
  const names = new Set(["Select"]);
  for (const match of code.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']@base-ui\/react(?:\/select)?["']/g,
  )) {
    for (const spec of match[1].split(",")) {
      const alias = /^\s*(?:type\s+)?Select\s+as\s+([\w$]+)\s*$/.exec(spec);
      if (alias) names.add(alias[1]);
    }
  }
  for (const match of code.matchAll(/import\s+\*\s+as\s+([\w$]+)\s+from\s*["']@base-ui\/react(?:\/select)?["']/g)) {
    names.add(`${match[1]}.Select`);
  }
  return [...names].map((name) => new RegExp(`<(${name.replace(/[.$]/g, "\\$&")})\\.Root(?=[\\s/>])`, "g"));
}

function localDialogNames(bare) {
  const names = new Set();
  for (const name of ["confirm", "alert", "prompt"]) {
    const patterns = [
      new RegExp(`\\b(?:const|let|var|function|class)\\s+${name}\\b`),
      new RegExp(`\\b(?:const|let|var)\\s*[{[][^=;]*\\b${name}\\b[^=;]*[}\\]]\\s*=`),
      new RegExp(`\\bimport\\s+(?:type\\s+)?(?:${name}\\b|\\{[^}]*\\b${name}\\b[^}]*\\})`),
    ];
    if (patterns.some((pattern) => pattern.test(bare))) names.add(name);
  }
  for (const name of parameterNames(bare)) names.add(name);
  return names;
}

const MODIFIER = /(?:\b(?:abstract|async|declare|get|override|private|protected|public|readonly|set|static)|\*)\s*$/;
const KEYWORD =
  /\b(?:await|case|catch|delete|do|else|for|if|in|instanceof|new|of|return|switch|throw|typeof|void|while|with|yield)\s*$/;

function inMemberPlace(bare, index) {
  let before = bare.slice(Math.max(0, index - 200), index);
  while (MODIFIER.test(before)) before = before.replace(MODIFIER, "");
  if (/(?:^|[{},;])\s*$/.test(before)) return true;
  return /[\w$)\]>"'`]\s*\n\s*$/.test(before) && !KEYWORD.test(before);
}

function followsProse(bare, index) {
  const before = bare.slice(Math.max(0, index - 200), index);
  return /[\w$][ \t]+$/.test(before) && !KEYWORD.test(before);
}

function parameterNames(bare) {
  const names = new Set();
  for (let open = bare.indexOf("("); open !== -1; open = bare.indexOf("(", open + 1)) {
    const close = closingBracket(bare, open);
    if (close === -1 || !isParameterList(bare, open, close)) continue;
    for (const [from, to] of splitArguments(bare, open, close)) bindingNames(bare.slice(from, to), names);
  }
  return names;
}

function isParameterList(bare, open, close) {
  const after = bare.slice(close, close + 200);
  if (/^\s*=>/.test(after)) return true;
  if (!/^\s*[{:]/.test(after)) return false;
  const before = bare.slice(Math.max(0, open - 200), open);
  if (/\bfunction\b\s*\*?\s*[\w$]*\s*(?:<[^()]*>)?\s*$/.test(before)) return true;
  const member = /([\w$]+)\s*$/.exec(before);
  if (member && !KEYWORD.test(before) && member[1] !== "async")
    return inMemberPlace(bare, open - before.length + member.index);
  return /^\s*:[^;=]*=>/.test(after);
}

function bindingNames(parameter, names) {
  const text = parameter.replace(
    /^\s*(?:@[\w$.]+(?:\([^)]*\))?\s*)*(?:(?:private|protected|public|readonly|override)\s+)*(?:\.\.\.)?\s*/,
    "",
  );
  if (text[0] !== "{" && text[0] !== "[") {
    const name = /^[\w$]+/.exec(text);
    if (name) names.add(name[0]);
    return;
  }
  const close = closingBracket(text, 0);
  if (close === -1) return;
  for (const [from, to] of splitArguments(text, 0, close)) {
    const part = text.slice(from, to);
    const renamed = text[0] === "{" ? /^\s*(?:[\w$]+|"[^"]*"|'[^']*'|\[[^\]]*\])\s*:/.exec(part) : null;
    bindingNames(renamed ? part.slice(renamed[0].length) : part, names);
  }
}

run(NAME, main);
