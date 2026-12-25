# Brief 118: The Reset zoom button of a note can be pressed on a phone

**Drawing:** design/118-reset-zoom-stands-above-the-bottom-bar/, approved 2026-12-25. Where a number here and the
drawing differ, the drawing wins.

**Depends on:** none.

**Builder:** Sonnet: one line of style and a spec.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When a note is zoomed in on a phone, the button that takes the zoom back lies under the bar at the bottom of the
screen and can't be pressed. This puts it above the bar.

The button's distance from the bottom counts the music player only (`apps/web/src/note-kit/NoteSheet.tsx:289`). The
bar is 64 px high and is there up to 820 px (`apps/web/src/components/BottomBar.tsx:9`). The app has a variable for
its height, `--bar-offset` (`apps/web/src/styles/globals.css:291` and `:301`), which the player and the LaTeX editor
use (`apps/web/src/player/PlayerDock.tsx:29`, `apps/web/src/latex/LatexEditor.tsx:636`). Seen by the builder of brief
70.

## As drawn

- A zoomed note at 390 px with the button above the bar, and above the music player when that is open.

## Decisions

All settled. None is open.

- **`--bar-offset` is added to the distance,** with `0px` when a host doesn't set it, so the note kit still works
  elsewhere.
- **On a phone it is 44 px high,** because 30 px is easy to miss with a finger.
- **From 821 px up nothing moves,** because the variable is 0 there, and the button keeps its height.

## Files you OWN

- `apps/web/src/note-kit/NoteSheet.tsx` (two lines), `apps/web/e2e/note-marks.spec.ts`
- `corpus/wiki/note-kit.md:167-170`, where the variables a host may give are listed

## Files you must NOT touch

- `apps/web/src/components/BottomBar.tsx`, `apps/web/src/styles/globals.css`

## What to do

1. Write the spec: at 390 px zoom in, press "Reset zoom", and the zoom is gone. It must fail first, because the bar
   takes the press.
2. Change the line and the wiki page.

## Acceptance

- The built page is captured beside the pictures in `design/118-reset-zoom-stands-above-the-bottom-bar/`, and the
  outcome names every difference.
- The spec fails before the change and passes after it.
- Captures at 390 px, with and without the player, match the drawing. One at 1280 px is the same as before.
- `npm run check` exits 0.
