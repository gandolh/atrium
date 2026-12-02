# Brief 30: The compile button is a split button whose menu switches Auto compile on and off, as in Overleaf

**Depends on:** 29 (the same header row).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked for a way to "choose to autocompille. Or you might do the compille button auto-compille
section like they do in overleaf."

Today [CompileButton.tsx](../../../apps/web/src/latex/CompileButton.tsx) is one solid button: "Compile", "Cancel"
while a compile runs, "Cancelling…" while it stops, with Ctrl/Cmd+Enter as its shortcut. `onCompile` in
[LatexEditor.tsx](../../../apps/web/src/latex/LatexEditor.tsx) flushes the draft (`flush()`) and compiles only if the
save succeeded. The API runs one compile at a time per account (not per project) and refuses a second with a 409,
never queueing it ([wiki/latex.md](../../wiki/latex.md), "The compile job"). Sources autosave 900 ms after the last keystroke.

## Decisions

All settled. None of them is open.

- **Copy Overleaf's Recompile button**: a split button in today's solid look. The main part reads "Compile" until the
  project has a PDF, then "Recompile"; while a compile runs it reads "Cancel" and stops it, as today. A chevron part on
  its right (its own 44 px target, `aria-label="Compile options"`) opens a menu with one group, **Auto compile**:
  **On** and **Off** (radio items).
- **Auto compile, when On**: after the open file's draft has been saved and the source has been idle for 2 seconds, the
  editor compiles. If a compile is already running in this editor, one more starts when it ends; never two at once and
  never more than one waiting, so this editor never causes a 409 by itself. If the API still answers 409 (another tab or
  project of the same account is compiling), the auto compile shows no error and tries once more 5 seconds later. Only source edits trigger it (not the title, not opening a file). A failed
  compile does not switch it off.
- **Remembered per browser**, in `localStorage` (inside `try`/`catch`), for every project. **Off by default.**
  Controller's call (owner may overrule): off, because every compile runs the typesetting engine on the shared server
  and the box's load should go down, not up.
- **No Settings modal** (brief 29 explains why). Ctrl/Cmd+Enter keeps compiling by hand.

## Files you OWN

- `apps/web/src/latex/CompileButton.tsx`, `apps/web/src/latex/LatexEditor.tsx` (the auto compile wiring)
- `corpus/`: the outcome, `log.md`, a line in `wiki/latex.md`

## Files you must NOT touch

- The API, the preview, the Export menu, `DiagnosticsPanel.tsx`.

## Steps

1. Before shots of the header at 1280x800 light and 390x844 dark into `corpus/verify/<date>-auto-compile/`.
2. The split button and its menu; the auto compile wiring with its single follow-up.
3. In the dev app with Auto compile on: type, pause, and see one compile; type during a compile and see exactly one
   more after it; watch the network panel for no 409. Start a compile in a second tab, then pause in the first: one
   quiet retry, no error shown. Switch it off, reload, find it off; switch it on, reload, find it
   on. Cancel a running compile from the main part.
4. After shots, plus the menu open.
5. A line in `wiki/latex.md` on auto compile.

## Acceptance

- [ ] The chevron opens the Auto compile menu; the choice survives a reload.
- [ ] With Auto compile on, a pause after an edit compiles once; edits during a compile cause one follow-up and no 409;
      a 409 caused by another tab is retried once without an error.
- [ ] With it off, nothing compiles without a press or Ctrl/Cmd+Enter.
- [ ] Light, sepia and dark checked; reduced motion keeps the spinner still.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): auto compile, through a settings modal or Overleaf's compile-button menu. The controller
  picked the compile-button menu (decided before this brief was written); the 2-second pause, the single follow-up and
  Off by default are the controller's calls.

## Outcome (2026-12-02)

- **Split button.** `CompileButton.tsx`: the main part reads Compile, Recompile once a PDF exists, Cancel while one
  runs. The chevron (`Compile options`, 44 px) opens the Auto compile menu with On and Off radio items (44 px rows
  under 820 px). Both parts are now 44 px high, like Export; at 390 px Compile and Export still wrap to row 2.
- **Auto compile.** The choice is in `localStorage` (`atrium.latex.autoCompile`), Off by default. `LatexEditor.tsx`:
  a source edit idle for 2 s compiles after the flush; a compile already running queues one follow-up, started when it
  ends; a 409 from the API is hidden and retried once after 5 s. Manual compile, cancel and turning it off clear the
  queued follow-up and the retry.
- **Walked in the dev app** against real compiles (a 7 s document): off by default, nothing compiled by itself and
  Ctrl+Enter compiled once; On, one pause gave one compile; edits during a compile gave exactly one follow-up and no
  409; a second tab holding the compile gave one 409 on the wire, one retry 5 s later and no error shown; On and Off
  survive a reload; Cancel from the main part stops a compile; the spinner is still under reduced motion. Light,
  sepia and dark shots in `verify/2026-12-02-auto-compile/`.
- **Owner step:** `node cli.ts atrium deploy` (web only).
