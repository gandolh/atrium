# Brief 41: The LaTeX editor's React warnings, 13 fixed

**Depends on:** 40 (it moves types in the same files).

**Builder:** Opus: the fixes change when the editor renders.

**Before you start:** run `brief-board guide`.

## Context

React's compiler rules find 48 places in Atrium's web app where a component reads a ref while it renders or sets state straight from an effect. Such code can show an old value or draw twice. The rules have been warnings since 2026-11-11 because each fix can change behaviour. The owner asked for all of them on 2026-12-12, in three briefs by area: the LaTeX editor here, the reader in [42](42-the-readers-react-warnings.md), the rest in [43](43-the-last-react-warnings-and-the-rules-are-errors-again.md).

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
