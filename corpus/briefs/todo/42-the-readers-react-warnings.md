# Brief 42: The reader's React warnings, 19 fixed

**Depends on:** nothing. Independent of brief 41.

**Builder:** Opus: page turns, resume and search all run through this code.

**Before you start:** run `brief-board guide`.

## Context

The second of three briefs that fix React's compiler warnings in Atrium's web app ([41](../done/41-the-latex-editors-react-warnings.md) has the why). This one is the reader: the EPUB and PDF views, the bars around them and the route that opens a book. It is the part used most, and where a stale value shows as a wrong page or a search that answers the last question.

## The 19 places (read 2026-12-12)

Under `apps/web/src/`:

- `routes/read.tsx`: refs read in render at 71 (twice), 75, 80, 91 and 104.
- `reader/epub/EpubReader.tsx`: state set in an effect at 128, 212 and 375; a mutation at 150; a memo the compiler can't keep at 240.
- `reader/pdf/PdfReader.tsx`: a ref at 425. `reader/pdf/use-pdf-outline.ts`: state in an effect at 12.
- `reader/chrome/SearchPanel.tsx`: state in an effect at 35, refs at 124 and 132. `ConvertControl.tsx`: 118. `VersionPicker.tsx`: 61. `use-auto-hide-chrome.ts`: a ref at 29.

`npx eslint apps/web/src/reader apps/web/src/routes/read.tsx` lists them.

## Decisions

All settled. None is open.

- **The fixing order and "no disabled rule" are brief 41's**, and so is the rule that a test comes first.
- **The tests:** `progress.spec.ts`, `swipe.spec.ts` and `focus.spec.ts` already walk parts of this. Add a `reader-state.spec.ts` for what they miss: open a book at its saved place, turn pages, search and step through the hits, close and reopen the panel, change the version, and let the bars hide and come back. It passes on today's code before any fix.
- **The saved reading position is the thing not to break.** After each commit, the progress spec runs.

## Files you OWN

- `apps/web/src/reader/**`, `apps/web/src/routes/read.tsx`
- `apps/web/e2e/reader-state.spec.ts` (new), `apps/web/e2e/fixtures.ts` (additions only)
- `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- `eslint.config.js`, the resume locator's format, the API

## Acceptance

- The eslint command above reports no `react-hooks/*` warning.
- The new spec passes before and after; the three existing specs still pass.
- `npm run check` passes.

## Owner steps

- Deploy Atrium.
