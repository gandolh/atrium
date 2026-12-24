import preset from "./vendor/house-style/knip.json" with { type: "json" };

export default {
  ...preset,
  ignore: [...preset.ignore, "apps/docs/**"],
  ignoreBinaries: ["pdftotext"],
  workspaces: {
    ".": { entry: ["scripts/*.mjs"], ignoreDependencies: ["domutils"] },
    "apps/web": {
      entry: ["src/note-kit/index.ts", "e2e/make-writing-assist-ink.mjs"],
      ignoreDependencies: ["@playwright/test"],
    },
  },
};
