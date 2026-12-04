module.exports = {
  extends: "./vendor/house-style/.dependency-cruiser.cjs",
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "A cycle makes load order matter and leaves no layer that can be read on its own.",
      from: { pathNot: ["^packages/typeset/src/", "^apps/web/src/latex/"] },
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      comment:
        "The preset's rule, plus a Vite `?url` import of a subpath a package exports (onnxruntime-web's WebAssembly file): Vite resolves it through the exports map with the query, this resolver drops it.",
      from: {},
      to: {
        couldNotResolve: true,
        pathNot: ["^virtual:", "^astro:", "(^|/)\\+types/", "^onnxruntime-web/ort-wasm-simd-threaded\\.wasm\\?url$"],
      },
    },
    {
      name: "no-circular-typeset-and-latex-editor",
      severity: "warn",
      comment: "The cycles that predate the rule, until they are broken.",
      from: { path: ["^packages/typeset/src/", "^apps/web/src/latex/"] },
      to: { circular: true },
    },
    {
      name: "note-kit-imports-nothing-of-the-app",
      severity: "error",
      comment:
        "The note kit may become a library: its files import React, npm packages, @ebook-reader/shared and each other, never the rest of the web app.",
      from: { path: "^apps/web/src/note-kit/" },
      to: { path: "^apps/web/src/", pathNot: "^apps/web/src/note-kit/" },
    },
    {
      name: "note-kit-through-its-index",
      severity: "error",
      comment:
        "The app uses the note kit through note-kit/index.ts only, so the kit's insides can change or move into a library without breaking callers.",
      from: { pathNot: "^apps/web/src/note-kit/" },
      to: { path: "^apps/web/src/note-kit/", pathNot: "^apps/web/src/note-kit/index\\.ts$" },
    },
  ],
};
