import { houseStyle, restrictedSyntax } from "./vendor/house-style/eslint.config.js";

export default [
  ...houseStyle({
    root: import.meta.dirname,
    web: "apps/web/src",
    tailwind: { css: "apps/web/src/styles/globals.css", order: true },
    server: ["apps/api/src", "packages/shared/src", "packages/typeset/src"],
    vitest: false,
    console: [
      "apps/api/src/scripts/seed-user.ts",
      "apps/api/src/server.ts",
      "apps/api/src/config.ts",
      "apps/api/src/db/migrations/20260830000000-baseline.ts",
      "apps/api/src/db/migrations/20260925000000-prune-cutover-orphans.ts",
      "apps/api/src/features/latex/compile.service.ts",
      "apps/api/src/features/library/convert.service.ts",
      "apps/api/src/features/library/extract.service.ts",
    ],
    typed: {
      project: [
        "apps/web/tsconfig.json",
        "apps/api/tsconfig.test.json",
        "packages/shared/tsconfig.json",
        "packages/typeset/tsconfig.test.json",
      ],
    },
    ignores: ["apps/docs/**", "apps/web/public/**"],
  }),
  {
    name: "atrium/quiet-select-hook",
    files: ["apps/web/src/components/QuietSelect.tsx", "apps/web/src/notes/NotesList.tsx"],
    rules: { "better-tailwindcss/no-unknown-classes": ["error", { ignore: ["quiet-select"] }] },
  },
  {
    name: "atrium/restricted-syntax",
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...restrictedSyntax,
        {
          selector: "CallExpression[callee.property.name='only'][callee.object.name=/^(describe|it|test)$/]",
          message: "Remove `.only`: it silently skips every other test.",
        },
      ],
    },
  },
  {
    name: "atrium/no-unnecessary-type-assertion-off",
    rules: { "@typescript-eslint/no-unnecessary-type-assertion": "off" },
  },
  {
    name: "atrium/react-compiler-rules-warn",
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];
