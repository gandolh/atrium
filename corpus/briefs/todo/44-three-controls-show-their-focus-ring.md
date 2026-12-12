# Brief 44: Three controls show their focus ring

**Depends on:** nothing.

**Builder:** Sonnet: three class lists and a check in the browser.

**Before you start:** run `brief-board guide`.

## Context

Someone moving through Atrium with the keyboard sees no ring on the colour picker's handle, the note tools' slider and the folders in "Move to". The classes ask for a ring, but `outline-none` beside them keeps it invisible. Taking that one class away brings the ring back.

## Why it happens (compiled and checked 2026-12-12, Tailwind 4.3)

`outline-none` sets `--tw-outline-style: none`, and `focus-visible:outline-2` draws with that variable, so the outline is 2 px wide and its style is still `none`. **`outline-hidden` does the same**, so it is not the fix, though an earlier note in this repo said so.

- `apps/web/src/note-kit/ColorPicker.tsx:64`
- `apps/web/src/note-kit/components/ui/Slider.tsx:34`
- `apps/web/src/notes/MoveToDialog.tsx:59`

## Decisions

All settled. None is open.

- **Delete `outline-none`** from those three class lists. The browser draws no outline without `:focus-visible`, so a mouse click still shows none.
- **The ring keeps its drawn look**: same width, offset and colour classes.
- **Leave every other `outline-none` alone.** Popups, menu items (they highlight), text fields with a border change and the reader's controls with `ring-*` (a shadow, not an outline) are right as they are.

## Files you OWN

- The three files above, `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- Everything else

## Acceptance

- In the browser, light and dark: Tab reaches each of the three, the ring shows, and `getComputedStyle(el).outlineStyle` is `solid`. A mouse click shows none.
- `npm run check` passes.

## Owner steps

- Deploy Atrium.
