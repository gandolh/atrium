# Brief 41: The LaTeX editor's React warnings, 13 fixed

**Depends on:** 40 (it moves types in the same files).

**Builder:** Opus: the fixes change when the editor renders.

**Before you start:** run `brief-board guide`.

## Context

React's compiler rules find 48 places in Atrium's web app where a component reads a ref while it renders or sets state straight from an effect. Such code can show an old value or draw twice. The rules have been warnings since 2026-11-11 because each fix can change behaviour. The owner asked for all of them on 2026-12-12, in three briefs by area: the LaTeX editor here, the reader in [42](../done/42-the-readers-react-warnings.md), the rest in [43](../todo/43-the-last-react-warnings-and-the-rules-are-errors-again.md).

## The 13 places (read 2026-12-12)

- `apps/web/src/latex/LatexEditor.tsx`: refs read in render at 92, 95, 105, 108, 244, 246, 258, 336, 338 and 355; state set in an effect at 342 and 349.
- `apps/web/src/latex/SourceEditor.tsx`: a ref read in render at 97.

Brief 40 may move the lines. `npx eslint apps/web/src/latex` lists them.

## Decisions

All settled. None is open.

- **A test comes first.** Before touching a place, a Playwright spec in `apps/web/e2e/latex.spec.ts` (new, beside the others, on the same fixtures) walks what it drives, and passes on today's code. Cover typing then saving, switching files, compiling, jumping from a diagnostic to its line, and leaving with an unsaved change.
- **How to fix, in this order of preference:** derive the value in render; set the state in the event handler that causes it; keep a "latest value" ref but write and read it only in effects and handlers; read an outside source with `useSyncExternalStore`; reset by `key`. React 19's `useEffectEvent` is fine where an effect needs the newest callback.
- **No rule is switched off on a line**, and no `eslint-disable`.
- **Nothing the user sees changes.** If a warning turns out to be a real bug, fix it and say so in the outcome note.

## Files you OWN

- `apps/web/src/latex/**`, `apps/web/e2e/latex.spec.ts`, `apps/web/e2e/fixtures.ts` (additions only)
- `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- `eslint.config.js` (brief 43 raises the rules), `packages/typeset/`, the API

## Acceptance

- `npx eslint apps/web/src/latex` reports no `react-hooks/*` warning.
- The new spec passes on the code before the fixes and after them.
- `npm run check` passes.

## Owner steps

- Deploy Atrium with briefs 42 and 43, or alone.

## Outcome (2026-12-14)

Built in cd55b32 (the spec, first) and 64758e2 (the fixes). `npx eslint apps/web/src/latex` reports no `react-hooks/*` warning, and the editor's two `eslint-disable` lines for `exhaustive-deps` are gone too.

- **The spec**, `apps/web/e2e/latex.spec.ts`, makes a scratch project through the API and walks typing saved after a pause, Ctrl+S, two files keeping their own text, a compile showing the PDF, auto compile saving before it compiles, a diagnostic opening its file at its line, leaving with an unsaved change, and a title edit. Those passed three times over on the code before the fixes and after them. Run it with one worker: the API allows one compile per account, so parallel copies of it collide.
- **The draft and the recovered copy** keep their refs, written by the setter that changes them, so `flush` stays stable and reads the newest text. The owner's ref is written in an effect.
- **The compile, write and title-save refs** went: TanStack's `mutate`, `mutateAsync` and `reset` are stable, so the callbacks use them directly. The auto compile starter is a `useCallback`, and the compiling flag lives in the effect that already watched it.
- **The first file to open** is picked while rendering, not from an effect.
- **`SourceEditor`** reaches its newest `onChange` and props through `useEffectEvent`.
- **A real bug, fixed:** the title was copied into state once, so after any refetch of the project (a compile, or the window regaining focus) a title renamed in another tab was written back over 0.9 s later. The title now shows the saved one until it is edited. A spec case for it fails on the old code and passes now; a case for deleting the open file joined it and passes on both.

**Checks run:** the spec (10 cases), a console probe of the editor (no React error or warning), `npm run check` passed: lint 0 errors, 333 warnings (346 before), typeset 647, API 216 (2 skipped), web 18. brief-board was not available in this session. **Owner steps:** deploy Atrium (web), with briefs 42 and 43 or alone.
