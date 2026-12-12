# Brief 40: The typesetting engine and the LaTeX editor lose their import cycles

**Depends on:** nothing. Runs before brief 41, which edits the same LaTeX files.

**Builder:** Sonnet: types move to files of their own; no behaviour changes.

**Before you start:** run `brief-board guide`.

## Context

The import rule "no cycles" is an error everywhere in Atrium but in `packages/typeset/src` and the LaTeX editor, where the cycles that were there before the rule are only warnings. Most of them are type imports pointing back at the file that uses them, so moving those types breaks them without changing what any page or PDF looks like. Then the rule is an error in the whole repo. The owner asked for this clean-up on 2026-12-12.

## What is there (read 2026-12-12)

`npx depcruise --config .dependency-cruiser.cjs packages apps --output-type err` reports 27 cycles under `no-circular-typeset-and-latex-editor`:

- **22 in the engine.** Three knots hold nearly all of them:
  - `macro/budget.ts` imports the type `AbortLike` from `compile.ts`, which imports `budget.ts`. Every file that spends budget (`doc/`, `layout/`, `macro/expand.ts`) is in this loop.
  - `font/handle.ts` re-exports two types of `font/latin-modern.ts`, which imports `fontkit-handle.ts`, which imports `handle.ts`.
  - `layout/` (`page.ts`, `vlist.ts`, `table.ts`, `float.ts`, `model.ts`), with `pdf/content.ts`, `image/index.ts` and `math/bridge.ts` against `math/index.ts`.
- **5 in the editor.** `DiagnosticsList`, `LatexNotifications`, `PublishDialog` and `LatexPreviewPane` all import the type `LatexJumpTarget` from `LatexEditor.tsx`, which imports them.

## Decisions

All settled. None is open.

- **A shared type moves to a file that imports nothing from the loop.** `AbortLike` to `packages/typeset/src/abort.ts`; `LatexJumpTarget` to `apps/web/src/latex/jump-target.ts`; in `layout/`, whatever `page`, `vlist`, `table` and `float` share goes to `layout/model.ts` or a new leaf file beside it.
- **`font/handle.ts` drops the re-export**; its callers import the two types from `latin-modern.ts`.
- **Where two functions call each other** (if one is left after the types move), the caller passes the function in as an argument. No dynamic import to hide a cycle.
- **The package's public exports stay as they are**, same names from the same entry points.

## Files you OWN

- `packages/typeset/src/**` (imports and the location of types), `apps/web/src/latex/**` (the same)
- `.dependency-cruiser.cjs`
- `corpus/todos/the-rules-and-flags-left-lowered-for-now.md`, `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- `packages/typeset/test/golden/`: if a golden file would change, the change is wrong
- The engine's algorithms, and the editor's markup or styles

## Steps

1. Break the engine's three knots, one commit each, running the typeset tests after each.
2. Move `LatexJumpTarget`.
3. In `.dependency-cruiser.cjs`, delete the rule `no-circular-typeset-and-latex-editor` and the `pathNot` on `no-circular`.
4. Remove the `.dependency-cruiser.cjs` item from the todo.

## Acceptance

- The depcruise command above reports no `no-circular*` line, and the second rule is gone from the config.
- `npm run check` passes, with the same number of typeset tests as before and no golden file changed.
