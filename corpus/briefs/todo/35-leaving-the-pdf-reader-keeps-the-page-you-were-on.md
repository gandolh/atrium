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
