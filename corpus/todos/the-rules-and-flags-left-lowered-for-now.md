---
title: The rules and flags left lowered for now
created: 2026-12-01
status: promoted
tags: [house-style]
---

# The rules and flags left lowered for now

**Promoted on 2026-12-12 to [brief 40](../briefs/todo/40-the-typesetting-engine-and-the-latex-editor-lose-their-import-cycles.md), [brief 41](../briefs/todo/41-the-latex-editors-react-warnings.md), [brief 42](../briefs/todo/42-the-readers-react-warnings.md), [brief 43](../briefs/todo/43-the-last-react-warnings-and-the-rules-are-errors-again.md).**

Until 2026-12-01 each of these sat in its config as a dated comment. The no-comments pass (house style rule 24) took
the comments out, and a lowered rule or a flag left off now keeps its "what turns it back" here. Close an item when the
config is back to the house default; the todo closes with the last one.

- **`.dependency-cruiser.cjs`.** A warning for now (2026-11-12): 26 import cycles, 22 in packages/typeset/src (compile.ts, doc/, font/, layout/ and macro/budget.ts import each other) and 4 among the LaTeX editor's web components. When those cycles are broken, this entry goes and the rule above covers them.
- **`eslint.config.js`.** Warnings for now (2026-11-11): react-hooks 7.1.1's compiler rules find 27 refs, 17 set-state-in-effect, 1 immutability and 1 preserve-manual-memoization in the web app, and fixing them changes behaviour. They go back to errors once each is fixed with a test around it.
