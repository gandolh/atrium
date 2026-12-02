# Brief 31: LaTeX errors and warnings sit in a notifications centre at the right of the Preview header

**Depends on:** 28 (the Preview header card and its right-hand slot), 30 (it tells a manual compile from an automatic
one).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "The errors and warnings should be shown in a notification center, maybe on right of
preview header card."

Today [DiagnosticsPanel.tsx](../../../apps/web/src/latex/DiagnosticsPanel.tsx) sits under the PDF in
[LatexPreviewPane.tsx](../../../apps/web/src/latex/LatexPreviewPane.tsx) and takes up to 38 percent of the pane's
height: a status line ("2 errors", "Compiled successfully.", "Compiled with 3 warnings."), the error rows, the warnings
and notes behind a disclosure, and the raw log behind another. Each row jumps to its file and line. The same panel is
rendered inside [PublishDialog.tsx](../../../apps/web/src/latex/PublishDialog.tsx) when saving to the gallery fails to
compile. Error rows carry a 2 px coloured stripe on the left (`border-l-2`), coloured danger.

Rows of `corpus/todos/unslop-the-ui.md` this brief applies, cited by their strings: "Compiled successfully." becomes
"Compiled.", and the error row's `border-l-2` stripe goes, its message set in the danger colour instead (the
detector's `side-tab` hit).

## Decisions

All settled. None of them is open.

- **A notifications button at the right end of the Preview header**: a bell icon, `aria-label` "Errors and warnings"
  with the counts appended ("2 errors, 1 warning"). A badge on it shows the count: danger fill for errors, a neutral
  fill for warnings alone, no badge when the last compile was clean or there is none.
- **It opens a popover** (the `components/ui/Popover` wrapper), 380 px wide at 821 px and up, the screen's width less
  16 px on a phone, at most 70 percent of the viewport tall with its own scroll. Inside: the status line, the errors,
  then the warnings and notes (open, not behind a disclosure, since the popover is opened to read them), then "Raw log"
  behind its disclosure. A row's press jumps to the line and closes the popover.
- **It opens by itself after a compile you asked for fails** (the button or Ctrl/Cmd+Enter). An auto compile (brief 30)
  never opens it, so typing is never interrupted; its badge still updates.
- **The panel under the PDF goes**, so the PDF gets the pane's full height. The pane's notice without a PDF becomes
  "Compile the project to see the PDF here."
- **One list, two homes**: the rows move into a `DiagnosticsList` component that the popover and the save-to-gallery
  dialog both render, so the dialog's compile-failure view keeps working.
- **The two unslop rows** above are applied in the list.

## Files you OWN

- `apps/web/src/latex/DiagnosticsPanel.tsx` (becomes the list), `apps/web/src/latex/LatexPreviewPane.tsx`, a new
  `apps/web/src/latex/LatexNotifications.tsx`, `apps/web/src/latex/PublishDialog.tsx` (its import only)
- `corpus/todos/unslop-the-ui.md` (its rows for this brief are marked promoted; add "done" to them at closeout), `corpus/`: the outcome, `log.md`,
  `wiki/latex.md`

## Files you must NOT touch

- The compile button, the Export menu, the PDF viewer's internals (brief 28), the API, the typesetting engine.

## Steps

1. Before shots of a project whose last compile failed with two errors and a warning, at 1280x800 light and 390x844
   dark, into `corpus/verify/<date>-latex-notifications/`.
2. The list component, the button with its badge, the popover, the opening rule.
3. In the dev app: a failing manual compile opens the popover; a row jumps to its line; a clean compile clears the
   badge; a warning-only compile shows the neutral badge; with Auto compile on, a failing auto compile only updates the
   badge; saving to the gallery a project that fails still lists the errors in the dialog.
4. After shots, plus the popover open at both sizes.

## Acceptance

- [ ] No panel sits under the PDF; the bell shows the right badge for errors, warnings only, and clean.
- [ ] The popover lists errors, warnings and notes, jumps to lines and fits a 360 px screen.
- [ ] A failing manual compile opens it; a failing auto compile does not.
- [ ] The save-to-gallery dialog still shows compile errors.
- [ ] Light, sepia and dark checked; the badge's text meets 4.5 to 1.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): errors and warnings in a notification centre, maybe at the right of the Preview header.
  The bell with a badge, the popover, opening it only after a manual compile fails and the shared list are the
  controller's calls.

## Outcome (2026-12-02)

- **Shared list.** `DiagnosticsPanel.tsx` became `DiagnosticsList.tsx` (renamed, not kept under the old name): status
  line, errors, warnings and notes open, "Raw log" behind its disclosure, no height cap of its own. "Compiled
  successfully." now reads "Compiled."; the error row has no `border-l-2` stripe and its message is `text-danger`.
  `PublishDialog.tsx` renders it on a `paper-low` band for its compile-failure view.
- **Bell.** `LatexNotifications.tsx`: a size-8 bell at the right end of the Preview header, `aria-label` "Errors and
  warnings, 2 errors, 1 warning". Badge: danger fill for any error, neutral `paper-container-high` for warnings only,
  none when clean or no compile. Popover (`components/ui/Popover`): `min(380px, 100vw - 16px)` wide, 70vh tall with its
  own scroll, fade with a reduced-motion path. A row press jumps and closes it.
- **Opening rule.** `LatexEditor.tsx` bumps a counter prop (`openSignal`) when a compile started through `onCompile`
  (button or Ctrl/Cmd+Enter) returns `failed`; the auto path never does. The pane's panel under the PDF is gone, and
  the empty notice reads "Compile the project to see the PDF here."
- **Badge contrast** (WCAG, from the theme tokens): errors, light 7.03 (paper-raised on danger), sepia 6.41, dark 7.93;
  warnings only, light 11.57 (ink on container-high), sepia 8.81, dark 10.38. All above 4.5.
- **Walk in the dev app** (scratch account; project with `\foo` and `\baz` undefined plus a 497 pt wide display):
  1. Manual failing Recompile: popover opened by itself, bell "2 errors, 1 warning", badge 3.
  2. Row press on `\baz`: popover closed, the editor's active line was line 6.
  3. Clean source, Recompile: badge gone, label plain "Errors and warnings", popover closed.
  4. Warning-only source, Recompile: neutral badge 1, popover stayed closed.
  5. Auto compile On, a failing edit: after the idle pause the badge went from "1 warning" to "2 errors, 1 warning",
     popover stayed closed.
  6. Export, Save to gallery on the failing project: the dialog lists 2 errors and the warning, with Close.
- **Shots** in `verify/2026-12-02-latex-notifications/`: before (1280 light, 390 dark), after closed and open at 1280
  light, sepia and dark, 390 dark and 360 light, plus the walk's warning-only, auto-badge and publish-failure shots.
- **Owner step:** `node cli.ts atrium deploy` (web only).
