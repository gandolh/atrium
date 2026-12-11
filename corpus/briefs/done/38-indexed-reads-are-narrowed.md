# Brief 38: Indexed reads are narrowed

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

Filed 2026-12-11 from [todos/the-rules-and-flags-left-lowered-for-now.md](../../todos/the-rules-and-flags-left-lowered-for-now.md),
its `tsconfig.base.json` and `eslint.config.js` items. The react-hooks warnings and the import cycles in that todo are
not part of this brief.

## Context

[tsconfig.base.json](../../../tsconfig.base.json) leaves `noUncheckedIndexedAccess` off where the house default
(`vendor/house-style/tsconfig.base.json`) has it on. Atrium writes the house flags out instead of extending the
vendored file, because the image build copies only `tsconfig.base.json`: that stays, and the flag is added by hand.

With the flag on, `tsc` reports (counted 2026-12-11): 184 errors in `packages/typeset/src` (83 in `pdf/svg.ts`, 28 in
`doc/build.ts`, 18 in `layout/table.ts`), 231 in `packages/typeset` with its tests, 36 in `apps/api` source (68 with
its tests), 117 in `apps/web`, 0 in `packages/shared`. The todo's counts (107, 17, 47) were older. Each error is an
indexed read (`xs[i]`, `record[key]`, a regex group, a tuple destructure) that may be `undefined`.

[eslint.config.js](../../../eslint.config.js) has an `atrium/no-unnecessary-type-assertion-off` block that turns
`@typescript-eslint/no-unnecessary-type-assertion` off, because without the flag the rule calls every `!` on an indexed
read unnecessary and its fix strips them. When the flag is on, the block goes.

## Decisions

All settled, none open. These are the controller's calls, 2026-12-11.

- Fix each compiler error by narrowing: a guard (`if (x === undefined) ...`), a destructure with a default where
  today's code already treats absence as a default, or `.at()` / `?.` where the surrounding code already copes with
  `undefined`.
- No new `!` in source: the vendored house config makes `@typescript-eslint/no-non-null-assertion` an error there.
  Tests follow the vendored test-file override as it stands.
- Behaviour for present values never changes. Where today's code would throw a `TypeError` on a missing entry, the
  guard throws an `Error` with a plain message saying what was missing, unless the function already has a defined "not
  found" path (return `null` / `undefined`, a 404, an empty state), which it then uses. In a React component, never
  throw during render for data that can be absent: use the component's existing empty or loading path.
- Work by compiler output, not by reading files whole: `tsc` per workspace, fix file by file, rerun. A helper only if
  the repo already has one or the same shape repeats ten times or more in one area.
- Unnecessary `as` casts and `!` that the re-enabled rule flags are removed (by hand where its fix is only a
  suggestion), then the diff is read.
- Tests keep their meaning; a test changes only where its own indexed reads need narrowing.

## Steps

1. Add `"noUncheckedIndexedAccess": true` to `tsconfig.base.json`; remove the `atrium/no-unnecessary-type-assertion-off`
   block from `eslint.config.js`.
2. Narrow the errors workspace by workspace: `packages/typeset` (source, then tests), `apps/api`, `apps/web`
   (typecheck after each).
3. Remove the now-unnecessary `!` and `as`; read the diff.
4. Prettier on the touched files, then `npm run check` once, through heavy.sh.
5. In the todo, mark the two items with this brief.

## Files you OWN

- `tsconfig.base.json`, `eslint.config.js`, and the source and test files the compiler names.
- The closeout: outcome note, `corpus/log.md`, the todo.

## Files you must NOT touch

- The react-hooks warning block in `eslint.config.js`, the `.dependency-cruiser.cjs` rule.

## Acceptance

- [ ] `noUncheckedIndexedAccess` is `true` and the eslint block is gone.
- [ ] `npm run check` exits 0; `bash corpus/lint.sh` passes.
- [ ] End move `ready_for_deploy`.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout (web and API source both change).

## Outcome (2026-12-11)

Built in `38d1773`. `noUncheckedIndexedAccess` is on in `tsconfig.base.json` and the `atrium/no-unnecessary-type-assertion-off`
block is gone. About 450 compiler errors (packages/typeset source 184 and one test file 47, api 36 source and 32 test,
web 35 after the router fix) are narrowed: 8 guards throw an `Error` with a plain message (or the existing
`JukeboxError` 404 for a missing queue entry), about 66 are guards or early exits, about 78 are defaults, `?.`/`??`
or `charAt`/`.at()`. No new `!`. The web router's three area redirects now come from one `areaRedirect` function:
destructuring `.map()` output had made the route tree lose its types and caused 80 of the web errors. The re-enabled
rule removed about 40 unnecessary `!` and casts (by its autofix, diff read), and 23 `as T` on knex and `res.json()`
calls became typed declarations or `json<T>()`. The todo's counts were old: typeset's source, not only its tests,
needed fixes. The test files changed only where their own indexed reads needed narrowing, plus one `assert.ok` added
before reads that an `assert.equal` used to narrow.
