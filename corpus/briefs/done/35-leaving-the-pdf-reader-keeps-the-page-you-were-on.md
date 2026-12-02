# Brief 35: Leaving the PDF reader keeps the page you were on

**Depends on:** nothing.

**Builder:** Opus. It starts with a diagnosis in the reader's progress path, where a wrong fix can lose a reader's place.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so). Follow the `diagnose` skill in the
owner's skills library: a fast pass/fail loop first, one hypothesis at a time.

Filed 2026-12-02 by the controller, from a finding of brief 28's builder.

## Context

While checking brief 28 (the LaTeX preview's own viewer), its builder saw this in the dev app, in a run that never
opened the LaTeX editor: a PDF book opened at page 1 and read to page 5 has the progress `0.125|5`; pressing "Back to
library" in the reader then sends a progress write that keeps the fraction but sets the locator back to the page the
book was opened at, `0.125|1`. The next visit opens the book at page 1, not page 5. It was not run against the code
before brief 28 (d58c7ac).

The progress path: [use-progress-sync.ts](../../../apps/web/src/lib/use-progress-sync.ts) debounces a write of
`{ fraction, locator }` from the reader store and flushes it on unmount, on a book or version change and on
`pagehide`; the locator is the store's `currentLocation` (a page number for a PDF). Resuming reads the locator back in
[use-hydrate-book.ts](../../../apps/web/src/lib/use-hydrate-book.ts) (`resumeLocation`). The PDF reader is
[PdfReader.tsx](../../../apps/web/src/reader/pdf/PdfReader.tsx).

## Decisions

All settled. None of them is open.

- **Reproduce before fixing.** The loop is a test, or failing that a scripted walk on the dev app, that opens a PDF
  book at page 1, moves to page 5, leaves with "Back to library" and reads the stored progress. Run it on today's
  code and on d58c7ac: if d58c7ac does not show the fault, brief 28's viewer is the cause and the fix goes there
  (`apps/web/src/latex/`) instead; say which in the outcome.
- **The rule after the fix:** every progress write carries the locator of the page in view when it is sent; leaving
  the reader by any route ("Back to library", the browser's back, closing the tab) stores the page the reader was on,
  and the next visit opens there. The fraction and the locator always describe the same place.
- **The loop stays as a regression test** beside the code it covers.
- **EPUB is checked too:** the same walk on an EPUB book (its locator is a CFI) must keep its place; if it shows the
  same fault, fix it in the same change.

## Files you OWN

- `apps/web/src/reader/` (only what the fix needs), `apps/web/src/lib/use-progress-sync.ts`,
  `apps/web/src/store/reader-store.ts`, the tests beside them
- `apps/web/src/latex/` only if the diagnosis shows brief 28's viewer is the cause
- `corpus/`: the outcome, `log.md`, a line in `wiki/` where the reader's progress is described

## Files you must NOT touch

- The API and its progress route, the offline store's format, the Jukebox, the LaTeX editor's header (briefs 29, 30).

## Steps

1. The loop, on today's code and on d58c7ac; write down what each shows.
2. One hypothesis at a time until the loop names the cause.
3. The fix and the regression test; the EPUB walk.
4. On the dev app: read a PDF to page 5, leave by "Back to library", reopen: it opens at page 5. The same after the
   browser's back button.

## Acceptance

- [ ] The outcome names the cause with its `file:line`, and says whether d58c7ac had the fault.
- [ ] The regression test fails before the fix and passes after it.
- [ ] A PDF read to page 5 and left by "Back to library" or the browser's back reopens at page 5; an EPUB keeps its
      place the same way.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout (web only), unless the fix needs the API, which this brief
  does not expect.

## Owner decisions

- None asked. A reader losing its place is a fault, so fixing it is the controller's call.

## Outcome (2026-12-02)

Built in commits 7b3c992 (the rewind) and 4d0047f (the EPUB's first display). d58c7ac had the fault: brief 28's
viewer is not the cause, and nothing in `apps/web/src/latex/` changed.

### The loop

[apps/web/e2e/progress.spec.ts](../../../apps/web/e2e/progress.spec.ts), on the dev app (API on a scratch storage root,
a scratch account, Vite under `/atrium/`). Each of its four cases uploads a tiny fixture that sits beside the spec (an
8-page PDF, a 6-chapter EPUB), opens it from the library, turns four pages, waits past the 1.2 s debounce and reads the
stored progress. Then it leaves by "Back to library" or by `page.goBack()`. It checks that the stored progress is
unchanged, reopens the book from the library at the same page, and reloads the page to check it again. Run with
`E2E_BASE_URL`, `E2E_CHROMIUM`, `SEED_USERNAME` and `SEED_PASSWORD` set, like the other e2e specs.

- **Today's code (9b81c87):** red on all four. PDF: `0.625|5` becomes `0.625|1` on leaving. The 40-page PDF of the
  first runs showed the report's exact `0.125|5` to `0.125|1`. EPUB: the in-session reopen opens at page 1.
- **d58c7ac:** the ruling's way (a). `git archive d58c7ac apps/web | tar -x` and `git archive d58c7ac tsconfig.base.json`
  went into a scratch folder, with the root `node_modules` linked and Vite on the same port. Vite served the old tree:
  `src/latex/use-preview-reader-isolation.ts` answered with its module, `LatexPdfView.tsx` fell back to `index.html`.
  The API was today's, which differs from d58c7ac only in the LaTeX routes. Result: the same four failures, the same
  values (`0.125|5` to `0.125|1`; the EPUB CFI back to the one it opened at, with the fraction kept). That run used the
  loop's first form: a 40-page PDF and an EPUB uploaded by hand, no reload step. The final spec's red carries over,
  because `diff -rq` of today's `apps/web/src` against the d58c7ac copy differs only under `latex/` and `jukebox/`.

### The cause

1. **The reader rewinds on every mount.** [PdfReader.tsx](../../../apps/web/src/reader/pdf/PdfReader.tsx) at 9b81c87
   lines 84-85, and `EpubReader.tsx` lines 227-228, set the store's `currentLocation` to `initialLocation`: the place
   the book was opened at. The fraction keeps the place read to. `setLoadedBook` (`reader-store.ts:148`) never cleared
   the live location, so a reader could not tell a remount from a fresh open.
2. **Leaving remounts the reader for one render.** `AppShell.tsx:13` returns a bare fragment on `/read` and the full
   shell elsewhere. `useShellChrome` reads the router's `location.pathname` (`shell-context.tsx:9`), which moves to `/`
   before the outlet's matches do. So the shell changes shape around an outlet still rendering `/read`, and React
   remounts the reader. The remounted reader rewinds (1). Its `useProgressSync` has a fresh `lastSent`, so the unmount
   flush (`use-progress-sync.ts:79`) writes the fraction with the old locator. Shown by logging the open effect: after
   the click, the shell rendered "full", the reader unmounted, then opened again at `/atrium/` with "current 5
   initial 1", and the last PATCH was `0.125|1`. With `AppShell.tsx:13` removed for one run, there was no second open
   and the stored page stayed 5. The reopen then failed alone ("current 5 initial 1" again), so the rewind (1) is the
   fault and the remount is only what exposes it on leaving.
3. **EPUB, a second fault.** With (1) fixed, the EPUB reopened at page 4, not 5. A full reload at the stored page-5
   CFI also landed on page 4, on fixed and on unfixed code. A second `rendition.display()` of the same CFI, after the
   load settled, landed on page 5 (`epubcfi(/6/2!/4/16/1:367)` exactly). So the first display, which react-reader
   makes as the rendition is created (`location={cfi ?? 0}`, `EpubReader.tsx:646`), lands a page early, and a display
   after the layout settles lands right. What changes in between was not isolated. `useEpubTheme` re-anchors after a
   theme change, but not after the first application (`use-epub-theme.ts:225-226`). Ruled out: the theme landing
   after the first render (it was applied at 1009 ms, the section rendered at 1068 ms).

### The fix

- `setLoadedBook` and `setLoadedFile` clear `currentLocation`, so the live location always belongs to the loaded file.
  `openingLocation(state)` returns it, or `initialLocation` when it is unset. Both readers open there. A remount on
  leaving and a second visit in the same session keep the page. By reading the code (not walked): a version switch and
  the twin switch still start from their own resume point, and `VersionPicker`'s same-file reset still lands on page
  1. Closing the tab was not walked; its `pagehide` flush is unchanged.
- The EPUB reader keeps the CFI it opened at. After the first relocation it waits for `settledLayout` (now exported
  from `use-epub-theme.ts`: fonts loaded, frame width stable for six frames, 2 s cap) and displays that CFI once more
  through `jumpTo`, unless the reader has moved since. It does this on every EPUB resume, also when the first display
  was right, so the cover overlay fades in and out once shortly after opening; that was not looked at on screen. Until
  the second display, the live location is the early page, so leaving within that window (up to the 2 s cap) would
  store it; not tested. Narrowing it to "only when the first relocation's start CFI differs from the opening CFI" is
  a possible follow-up.
- The API, the offline store's format, the Jukebox and the LaTeX editor's header are untouched. `AppShell.tsx` is
  untouched (outside this brief's files), so the reader still mounts once more on every leave. It now does no harm.

### Runs (the same spec, final version)

- Unfixed (both fixes reverted in the working tree), twice: `4 failed`. PDF: "leaving keeps the place",
  `- "locator": "5"`, `+ "locator": "1"`. EPUB: "Expected: "5" Received: "1"".
- The rewind fix only (7b3c992): `2 failed`, `2 passed (1.7m)`. EPUB: "Expected: "5" Received: "4"".
- Both fixes (4d0047f), twice: `4 passed (1.4m)` and `4 passed (1.2m)`.

No unit test was added. `reader-store.ts` imports the auth client, the query client and `window` listeners when it
loads. The web unit tests are DOM-free `node:test` files, so the e2e walk is the regression test. It sits in
`apps/web/e2e/` with the other walks and is not part of `npm run check`.

### Checks

- `npm run check` exit 0 after the last code change (typecheck, lint, format, conventions, tests).
- `bash corpus/lint.sh` exit 0 with this closeout.
- Skipped: the walk at a 390x844 phone viewport and in scroll mode (the spec runs at 1280x800, paged), and the rest
  of the e2e suite, which the brief does not name.
- Owner step: `node cli.ts atrium deploy` from the vps-deploy checkout (web only).
