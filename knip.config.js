import preset from "./vendor/house-style/knip.json" with { type: "json" };

export default {
  ...preset,
  ignore: [...preset.ignore, "apps/docs/**"],
  ignoreBinaries: ["pdftotext"],
  workspaces: {
    ".": { entry: ["scripts/*.mjs"] },
    "apps/web": { entry: ["src/note-kit/index.ts"], ignoreDependencies: ["@playwright/test"] },
  },
};
