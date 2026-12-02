# Brief 28: The LaTeX preview fills its pane under an always-visible header card

**Depends on:** 27 (it reshapes the panes the preview sits in).

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "The preview pdf panel should fill the available space, the Preview header should have
card background, full width and always visible."

What the preview does today ([LatexPreviewPane.tsx](../../../apps/web/src/latex/LatexPreviewPane.tsx)):

- It mounts the library's own reader, `PdfReader` from
  [PdfReader.tsx](../../../apps/web/src/reader/pdf/PdfReader.tsx), inside a box with `[contain:layout]` so the
  reader's `fixed` root is held to the pane. The reader is built for immersive reading: its running header (title and
  chapter) and its floating toolbar (contents, search, zoom, invert, page mode, page jump) fade out after a moment
  (`useAutoHideChrome`), and pages are capped to a reading measure (`max-w-measure`, at most 1000 px), so the page does
  not fill a wide pane.
- The reader writes the reader store (progress, location), which is why the preview needs
  [use-preview-reader-isolation.ts](../../../apps/web/src/latex/use-preview-reader-isolation.ts) to save and restore
  that store around it.
- Under the PDF, `DiagnosticsPanel` takes up to 38 percent of the height (brief 31 moves it out).
- Without a PDF, the pane shows a centred "Preview" notice.

There is no header the owner can rely on: what they saw is the reader's auto-hiding chrome.

## Decisions

All settled. None of them is open.

- **A preview viewer of its own**, `apps/web/src/latex/LatexPdfView.tsx`, on `react-pdf` (already a dependency), in
  place of the library reader. The reader stays exactly as it is for books. Reason: a preview wants fixed controls and
  a page as wide as its pane, and must not touch reading progress; the reader is built the other way round. With it,
  `use-preview-reader-isolation.ts` goes. Controller's call (owner may overrule): the preview loses the reader's
  contents panel and in-PDF search, as Overleaf's preview has neither; the browser's find still searches the rendered
  text layer. The alternative was an "embedded" mode inside `PdfReader`, which keeps those
  features at the cost of more branches in the main reading path.
- **The header card**, always visible, the full width of the pane, at its top: `paper-raised` with a 1 px `line` bottom
  edge (the band's look, the owner's "card background"). Left: "Preview". Right, once a PDF exists: "Page 3 of 12"
  (tabular figures, following the page most in view), zoom out, the zoom percent, zoom in, and Fit width. Its right end
  keeps a slot for brief 31's notifications button. On a phone the Preview tab shows the same header.
- **The PDF fills the pane**: continuous scroll, Fit width by default (the pane's width less a 16 px gutter each side),
  zoom in steps from 50 to 300 percent, pages on the pane's ground with the reader's page shadow. Only pages near the
  view render; the others hold their place at the first page's aspect, as the reader's scroll mode does. After a
  recompile the view stays on the same page.
- **Dark keeps today's inverted pages**: the reader inverts a PDF when the theme is dark (`inverted = theme ===
  "dark"`, the `invert(1) hue-rotate(180deg)` filter in `PdfReader.tsx`), so the preview does the same with the
  resolved theme, and a white page never glares in Dark.
- **Without a PDF** the header still shows, and today's notice sits under it.

## Files you OWN

- `apps/web/src/latex/LatexPreviewPane.tsx`, the new `apps/web/src/latex/LatexPdfView.tsx`, removing
  `apps/web/src/latex/use-preview-reader-isolation.ts`
- `corpus/`: the outcome, `log.md`, the preview lines in `wiki/latex.md`

## Files you must NOT touch

- `apps/web/src/reader/` (the library reader stays as it is), `DiagnosticsPanel.tsx` (brief 31), the editor's header
  (briefs 29 and 30), the API.

## Steps

1. Before shots of a project with a three-page PDF at 1280x800 light and 390x844 dark into
   `corpus/verify/<date>-latex-preview/`.
2. The viewer, the header card and the page indicator.
3. In the dev app: a 40-page document (generate one with a loop of sections) scrolls smoothly, the page indicator
   follows, zoom and Fit width work, a recompile keeps the page; a narrow and a wide split (brief 27's handle) both fill.
4. Open a book in the library reader afterwards and check its progress and position are untouched.
5. After shots, plus Dark and Sepia at 1280.
6. Update the preview lines in `wiki/latex.md`.

## Acceptance

- [ ] The header card shows at all times, full width, in every theme, on desktop and on the phone's Preview tab.
- [ ] At Fit width the page spans the pane less its gutters, at any split.
- [ ] In Dark the pages are inverted as they are today; in Light and Sepia they are not.
- [ ] The library reader behaves and looks as before, and its progress is not changed by the preview.
- [ ] `use-preview-reader-isolation.ts` is gone and nothing imports it.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): a preview that fills its space under a full-width, always-visible header with a card
  background. The preview's own viewer (and the reader features it drops), the header's contents and Fit width as the
  default are the controller's calls.
