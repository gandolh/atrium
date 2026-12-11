---
title: The rules and flags left lowered for now
created: 2026-12-01
status: open
tags: [house-style]
---

# The rules and flags left lowered for now

Until 2026-12-01 each of these sat in its config as a dated comment. The no-comments pass (house style rule 24) took
the comments out, and a lowered rule or a flag left off now keeps its "what turns it back" here. Close an item when the
config is back to the house default; the todo closes with the last one.

- **`.dependency-cruiser.cjs`.** A warning for now (2026-11-12): 26 import cycles, 22 in packages/typeset/src (compile.ts, doc/, font/, layout/ and macro/budget.ts import each other) and 4 among the LaTeX editor's web components. When those cycles are broken, this entry goes and the rule above covers them.
- **`eslint.config.js`.** (Promoted to [brief 38](../briefs/todo/38-indexed-reads-are-narrowed.md).) Off for now (2026-11-11): tsconfig.base.json does not set noUncheckedIndexedAccess, and without it this rule calls every `!` on an indexed read unnecessary, and its autofix strips them. When the flag comes on, this block goes.
- **`eslint.config.js`.** Warnings for now (2026-11-11): react-hooks 7.1.1's compiler rules find 27 refs, 17 set-state-in-effect, 1 immutability and 1 preserve-manual-memoization in the web app, and fixing them changes behaviour. They go back to errors once each is fixed with a test around it.
- **`tsconfig.base.json`.** (Promoted to [brief 38](../briefs/todo/38-indexed-reads-are-narrowed.md).) The house flags (vendor/house-style/tsconfig.base.json) are written here, not extended: the image build copies only this file. noUncheckedIndexedAccess stays off for now (2026-11-11): it needs about 107 fixes in the web app, 17 in the API source and 47 in typeset's tests, and it changes what the `!` on indexed reads mean. When it comes on, no-unnecessary-type-assertion comes back with it.
