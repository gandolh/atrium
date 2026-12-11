import js from "@eslint/js";
import vitest from "@vitest/eslint-plugin";
import betterTailwindcss from "eslint-plugin-better-tailwindcss";
import importX from "eslint-plugin-import-x";
import n from "eslint-plugin-n";
import reactHooks from "eslint-plugin-react-hooks";
import { dirname, resolve } from "node:path";
import tseslint from "typescript-eslint";

const CODE = "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}";
const TS = "**/*.{ts,tsx,mts,cts}";
const JS = "**/*.{js,jsx,mjs,cjs}";
const SOURCE_EXTENSIONS = "{ts,tsx,mts,cts,js,jsx,mjs,cjs}";
const CONFIG_FILES = [`**/*.config.${SOURCE_EXTENSIONS}`];
const DEFAULT_TESTS = [`**/*.test.${SOURCE_EXTENSIONS}`, `**/*.spec.${SOURCE_EXTENSIONS}`];
const TEST_FOLDERS = ["test", "tests", "__tests__", "testing", "e2e"];
const TEST_LIKE = [...DEFAULT_TESTS, `**/*-spec.${SOURCE_EXTENSIONS}`, ...TEST_FOLDERS.map((dir) => `**/${dir}/**`)];
const DEFAULT_ENV = ["**/config.ts"];
const DEFAULT_ASSERT_FUNCTIONS = ["expect", "expectTypeOf"];
const DEFAULT_IGNORES = ["**/vendor/**", "**/dist/**", "**/coverage/**"];

export const restrictedSyntax = [
  {
    selector: "TSEnumDeclaration",
    message: "Write a union of string literals, or an `as const` object, instead of an enum.",
  },
];

const KNOWN_OPTIONS = new Set([
  "root",
  "web",
  "server",
  "scripts",
  "tests",
  "playwright",
  "defaultExports",
  "console",
  "env",
  "assertFunctionNames",
  "tailwind",
  "vitest",
  "typed",
  "untyped",
  "ignores",
]);

/**
 * @param {object} [options]
 * @param {string} [options.root]
 * @param {string | string[]} [options.web]
 * @param {string | string[]} [options.server]
 * @param {string[]} [options.scripts]
 * @param {string[]} [options.tests]
 * @param {string[]} [options.playwright]
 * @param {string[]} [options.defaultExports]
 * @param {string[]} [options.console]
 * @param {string[]} [options.env]
 * @param {string[]} [options.assertFunctionNames]
 * @param {{ css: string, order?: boolean, ignore?: string[] }} [options.tailwind]
 * @param {boolean} [options.vitest]
 * @param {{ project?: true | string | string[], allowDefaultProject?: string[] }} [options.typed]
 * @param {string[]} [options.untyped]
 * @param {string[]} [options.ignores]
 * @returns {import("eslint").Linter.Config[]}
 */
export function houseStyle(options = {}) {
  for (const key of Object.keys(options)) {
    if (!KNOWN_OPTIONS.has(key)) throw new Error(`houseStyle: unknown option "${key}"`);
  }
  const root = resolve(options.root ?? process.cwd());
  const web = list(options.web);
  const scripts = options.scripts ?? ["scripts"];
  const tests = options.tests ?? DEFAULT_TESTS;
  const playwright = options.playwright ?? [];
  const env = options.env ?? DEFAULT_ENV;
  const assertFunctionNames = options.assertFunctionNames ?? DEFAULT_ASSERT_FUNCTIONS;
  const typed = options.typed ?? {};
  const webFiles = web.map((dir) => `${trim(dir)}/**/*.{ts,tsx,js,jsx}`);

  /** @type {import("eslint").Linter.Config[]} */
  const config = [
    { name: "house-style/ignores", ignores: [...DEFAULT_IGNORES, ...(options.ignores ?? [])] },
    {
      name: "house-style/tsconfig-root",
      languageOptions: { parserOptions: { tsconfigRootDir: root } },
    },

    js.configs.recommended,
    ...tseslint.configs.recommended,

    {
      name: "house-style/base",
      files: [CODE],
      plugins: { "import-x": importX, n },
      rules: {
        "@typescript-eslint/no-unused-vars": [
          "error",
          {
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrorsIgnorePattern: "^_",
            destructuredArrayIgnorePattern: "^_",
          },
        ],
        "no-restricted-syntax": ["error", ...restrictedSyntax],
        "@typescript-eslint/no-explicit-any": "error",
        "@typescript-eslint/no-non-null-assertion": "error",
        "@typescript-eslint/ban-ts-comment": [
          "error",
          {
            "ts-expect-error": "allow-with-description",
            "ts-ignore": true,
            "ts-nocheck": true,
            "ts-check": false,
            minimumDescriptionLength: 3,
          },
        ],
        "no-warning-comments": ["error", { terms: ["todo", "fixme"], location: "start" }],
        "no-console": "error",
        "import-x/no-default-export": "error",
        "n/no-process-env": "error",
      },
    },
    {
      name: "house-style/process-env",
      files: [...env, ...CONFIG_FILES],
      rules: {
        "n/no-process-env": "off",
      },
    },

    {
      name: "house-style/typed",
      files: [TS],
      languageOptions: {
        parserOptions: {
          ...(typed.project === undefined
            ? { projectService: { allowDefaultProject: typed.allowDefaultProject ?? [] } }
            : { project: typed.project }),
          tsconfigRootDir: root,
        },
      },
      rules: {
        "@typescript-eslint/no-floating-promises": [
          "error",
          {
            allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: ["describe", "it", "test"] }],
          },
        ],
        "@typescript-eslint/no-misused-promises": "error",
        "@typescript-eslint/await-thenable": "error",
        "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
        "@typescript-eslint/no-unnecessary-type-assertion": "error",
        "@typescript-eslint/consistent-type-imports": [
          "error",
          { disallowTypeAnnotations: false, fixStyle: "inline-type-imports" },
        ],
        "@typescript-eslint/no-import-type-side-effects": "error",
      },
    },
    {
      ...tseslint.configs.disableTypeChecked,
      name: "house-style/untyped",
      files: [JS, ...CONFIG_FILES, ...(options.untyped ?? [])],
    },
    {
      name: "house-style/node-globals",
      files: [JS],
      languageOptions: { globals: n.configs["flat/recommended-module"].languageOptions.globals },
    },
    {
      name: "house-style/commonjs-globals",
      files: ["**/*.cjs"],
      languageOptions: n.configs["flat/recommended-script"].languageOptions,
    },
  ];

  if (webFiles.length > 0) {
    config.push({
      name: "house-style/react",
      files: webFiles,
      plugins: { "react-hooks": reactHooks },
      rules: reactHooks.configs.recommended.rules,
    });
  }

  if (webFiles.length > 0 && options.tailwind) {
    const css = resolve(root, options.tailwind.css);
    config.push({
      name: "house-style/tailwind",
      files: webFiles,
      plugins: { "better-tailwindcss": betterTailwindcss },
      settings: { "better-tailwindcss": { entryPoint: css, cwd: dirname(css) } },
      rules: {
        "better-tailwindcss/no-unknown-classes": options.tailwind.ignore
          ? ["error", { ignore: options.tailwind.ignore }]
          : "error",
        "better-tailwindcss/no-deprecated-classes": "error",
        ...(options.tailwind.order ? { "better-tailwindcss/enforce-consistent-class-order": "error" } : {}),
      },
    });
  }

  if (options.vitest ?? true) {
    config.push({
      name: "house-style/vitest",
      files: tests,
      ...(playwright.length > 0 ? { ignores: playwright } : {}),
      plugins: { vitest },
      rules: {
        ...vitest.configs.recommended.rules,
        "vitest/expect-expect": ["error", { assertFunctionNames }],
        "vitest/valid-expect": ["error", { maxArgs: 2 }],
        "vitest/no-conditional-expect": "off",
        "vitest/no-standalone-expect": [
          "error",
          { additionalTestBlockFunctions: ["beforeAll", "beforeEach", "afterAll", "afterEach"] },
        ],
      },
    });
  }

  config.push(
    {
      name: "house-style/tests",
      files: [...TEST_LIKE, ...tests, ...playwright],
      rules: {
        "@typescript-eslint/no-non-null-assertion": "warn",
        "n/no-process-env": "off",
        "no-console": "off",
      },
    },
    {
      name: "house-style/console",
      files: [...scripts.map((dir) => `${trim(dir)}/**`), ...(options.console ?? [])],
      rules: {
        "no-console": "off",
      },
    },
    {
      name: "house-style/scripts",
      files: scripts.map((dir) => `${trim(dir)}/**`),
      rules: {
        "n/no-process-env": "off",
      },
    },
    {
      name: "house-style/default-exports",
      files: [...CONFIG_FILES, "**/*.d.ts", ...(options.defaultExports ?? [])],
      rules: {
        "import-x/no-default-export": "off",
      },
    },
  );

  return config.filter((block) => !Array.isArray(block.files) || block.files.length > 0);
}

function list(value) {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function trim(dir) {
  return dir.replace(/^\.\//, "").replace(/\/+$/, "");
}

export default [{ name: "house-style/vendored-copy", ignores: ["**"] }];
