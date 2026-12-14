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

## Outcome (2026-12-14)

Built in e22039b (the spec, first), 6fad783 (the bars, search, the PDF view and the version picker), ed4d1db (the EPUB view) and abe0798 (the read route). `npx eslint apps/web/src/reader apps/web/src/routes/read.tsx` reports no warning at all, and the EPUB view's `eslint-disable` for `exhaustive-deps` is gone too. The web app has 16 `react-hooks` warnings left, the ones brief 43 lists.

- **The spec**, `apps/web/e2e/reader-state.spec.ts`, uploads the progress-walk PDF and EPUB and walks: a PDF opening at a saved page and turning both ways, PDF search stepping to hits and answering the last question with a reopened panel empty, EPUB search landing in a later chapter, the version picker on a twice-published LaTeX project, and the bars hiding when idle and coming back on a move. It passed three times over on the code before the fixes. `progress.spec.ts` ran after each commit; it, `focus.spec.ts`, `swipe.spec.ts` and the new spec pass on the final code.
- **The bars** schedule with the `idleMs` prop rather than a ref copied on each render.
- **The PDF view** keeps its page-turn direction as state, set by the handler that turns the page. Its outline is kept with the document it came from, so a new document shows no old outline while its own loads, and no effect clears it.
- **The search panel** keeps the query it ran as state and clears itself while rendering when it closes; the effect only cancels a running search and focuses the field.
- **The "looks scanned" note** is latched while rendering.
- **The version picker** opens a version through a TanStack mutation, so the busy row and the error come from the mutation, and the effect that opens the last-read version sets no component state.
- **The EPUB view** is keyed on its file, so a new book or version mounts fresh and the effect that reset eight values goes. The resize listener follows a value worked out while rendering, and the rail's chapter ticks are a memo.
- **The read route** keeps which copy of a converted pair opens as state, settled once per requested id while rendering, in place of a ref written inside a memo.

**Found, not fixed** (both happen the same on the old code; neither is a React warning):

- **A converted copy read last does not reopen.** The route opens the converted copy when its `lastReadAt` is newer than the library row's, but `listLibraryForProfile` already gives the source row the newer of the two progresses, so on a fresh list the two are equal and the source opens. Only a library list cached from before the copy was read picks the copy. Checked by linking an uploaded PDF and EPUB in a scratch database; no calibre here to make a real pair.
- **Switching versions does not save the version you switched to** when the page and the page count stay the same (a one-page PDF, say): the progress sync only writes when the fraction changes, so the reader reopens on the version it saved before. The spec sets that progress through the API to test the reopening.

**Checks run:** the specs above, `npm run check` passed: lint 0 errors, 314 warnings (333 before), typeset 647, API 216 (2 skipped), web 18. brief-board was not available in this session. **Owner steps:** deploy Atrium (web), with briefs 41 and 43 or alone.
