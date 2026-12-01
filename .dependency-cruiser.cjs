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
      name: "no-circular-typeset-and-latex-editor",
      severity: "warn",
      comment: "The cycles that predate the rule, until they are broken.",
      from: { path: ["^packages/typeset/src/", "^apps/web/src/latex/"] },
      to: { circular: true },
    },
  ],
};
