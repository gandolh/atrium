# Brief 27: In the LaTeX editor the source sits on white, the split between source and preview drags, and "Saved" shows its date

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked, about an open LaTeX project: "On the document side, we should have white background and
the bar from middle should be draggable so that we can give more space for text side or PDF side. [...] Saved text
should also say the date on which it was saved."

What [LatexEditor.tsx](../../../apps/web/src/latex/LatexEditor.tsx) does today:

- At 768 px and up (`md:`) three panes sit side by side: the file tree at a fixed 240 px, then the source and the
  preview at `flex-1` each, so the split is always half and half. The line between them is a plain border. On a phone
  the panes are tabs (Files, Source, Preview).
- The source pane is `bg-paper-low`, and the CodeMirror theme in
  [source-theme.ts](../../../apps/web/src/latex/source-theme.ts) paints the editor and its gutter with `--paper-low`
  (`#e2e5e9` in Light since brief 15), a light gray, not white.
- `SaveState` shows "Saved", "Saving…", "Unsaved changes" or "Not saved" with no time. Each `LatexFile` carries an
  `updatedAt` ([latex.ts](../../../packages/shared/src/latex.ts)), and the write mutation answers with the written
  file.

## Decisions

All settled. None of them is open.

- **The source sits on `paper-raised`**: white in Light, the raised surface in Dark and Sepia (a white pane in a dark
  theme would glare). Both the pane and the CodeMirror theme (editor and gutter) move from `--paper-low` to
  `--paper-raised`; the active line keeps its tint. Brief 15 measured the code colours on the raised fill at 7.78 and
  8.31 to 1 in Light and 8.12 and 7.24 to 1 in Dark, above the bar; check Sepia.
- **A drag handle between the source and the preview** at 768 px and up, as VS Code and Overleaf have: an 8 px wide hit
  area around the 1 px line, a grip that shows on hover and focus, `role="separator"` with `aria-orientation="vertical"`,
  `aria-valuenow` (the source's share in percent) and `aria-label="Resize the source and the preview"`. Drag with a
  pointer (pointer capture, so the PDF under the cursor does not take the events); Left and Right move it 5 percent,
  Home and End go to the limits; a double click returns it to half and half. Each side keeps at least 25 percent. The
  share is kept per browser in `localStorage` (inside `try`/`catch`). The file tree keeps its 240 px. Phones keep the
  tabs.
- **"Saved" names its moment**: "Saved 2 Dec, 14:32" (day, short month and time in the browser's locale; the year too
  when it is not the current one), from the open file's `updatedAt`: the write's answer after a save, the file list's
  value when a file is opened unchanged. The other states keep their words.

## Files you OWN

- `apps/web/src/latex/LatexEditor.tsx` (the panes, `SaveState`), `apps/web/src/latex/source-theme.ts`, a new
  `apps/web/src/latex/SplitHandle.tsx`
- `corpus/`: the outcome, `log.md`, a line in `wiki/latex.md`

## Files you must NOT touch

- The preview pane and the PDF reader (brief 28), the file tree and the header's buttons (brief 29), the compile
  button (brief 30), the API.

## Steps

1. Before shots of an open project at 1280x800 light and 390x844 dark into `corpus/verify/<date>-latex-split/`.
2. The white source, the handle with its keyboard path and memory, the dated "Saved".
3. In the dev app: drag both ways to the limits, use the keys, double click, reload and find the share kept; edit and
   watch "Saving…" turn into "Saved" with the time.
4. After shots, the same sizes, plus Sepia and Dark at 1280.

## Acceptance

- [ ] The source and its gutter are white in Light; Dark and Sepia use their raised surface; the code colours keep
      at least 4.5 to 1 in all three.
- [ ] The split drags with a pointer and the keyboard, stops at 25 percent a side, resets on a double click and is kept
      after a reload.
- [ ] "Saved" shows the date and time of the last save, and of the file's last change when opened.
- [ ] Phones keep the three tabs unchanged.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): a white document side, a draggable middle bar, the date on "Saved". White only in Light
  (the raised surface in Dark and Sepia), the 25 percent limits, the remembered share and the date format are the
  controller's calls.

## Outcome

Built 2026-12-02. Code in `apps/web/src/latex/` (`LatexEditor.tsx`, `SplitHandle.tsx`, `source-theme.ts`); shots in
`verify/2026-12-02-latex-split/` (before and after at 1280x800 Light and 390x844 Dark; after also Sepia and Dark at
1280, and a 35 percent split).

- **White source.** The pane, the editor and the gutter use `--paper-raised`. Contrast measured from the token values
  (WCAG ratios, on the raised fill, then on the active-line tint, `--paper-container` at 55 percent over it):

  | Theme | Command (`--code-command`) | Argument (`--code-arg`) | Ink | Gutter and comments (`--ink-variant`) |
  | ----- | -------------------------- | ----------------------- | --- | ------------------------------------- |
  | Light | 7.78 / 6.64                | 8.31 / 7.10             | 17.37 / 14.83 | 6.93 / 5.92                  |
  | Sepia | 7.74 / 7.03                | 8.29 / 7.53             | 11.88 / 10.80 | 7.22 / 6.56                  |
  | Dark  | 8.12 / 7.52                | 7.24 / 6.71             | 13.40 / 12.42 | 6.17 / 5.72                  |

  Every pair is above 4.5 to 1.
- **The split.** Checked in the dev app: a drag to either edge stops at 25 and 75 percent, Home and End, Left and
  Right (5 percent), a double click back to 50, and the share (35) survived a reload. The handle takes no layout width
  (8 px hit area, negative margins), so the shares are of the whole pair.
- **Dated "Saved".** Editing showed "Unsaved changes", then "Saved Dec 2, 08:33 PM" (the browser's en-US format; en-GB
  gives "2 Dec, 20:33"). Opening an unchanged file shows its list `updatedAt`.
- **Deviation.** The title input got `min-w-28` (was `min-w-0`), because the longer save label squeezed the title to
  two letters at 390 px; the header now wraps its buttons instead.
- **Checks.** `npm run check` exit 0; `bash corpus/lint.sh` exit 0.

**Owner steps:** `node cli.ts atrium deploy` from the vps-deploy checkout (web only; no API change).

