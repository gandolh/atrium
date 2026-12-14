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

## Outcome (2026-12-14)

Built in fa14be2. `outline-none` is gone from the three class lists, and the rings keep their width, offset and colour classes.

- **One change beyond the brief, for the slider.** Deleting `outline-none` was enough for the colour wheel's handle and the Move to choices, but not for the brightness slider: Base UI's thumb is a `div` holding a range `input`, and the focus lands on the input, so `focus-visible:` on the thumb never matches. The thumb's two ring classes became `has-focus-visible:outline-2 has-focus-visible:outline-accent`, which draw the same ring when the input inside has keyboard focus. `:has()` is Baseline widely available since mid-2026.
- **Measured in the browser** with a throwaway Playwright probe, before and after. Before, `outlineStyle` was `none` on all three. After, Tab reaches each and the outline is `solid`, 2 px, in the accent: `rgb(43, 81, 133)` in light, `rgb(151, 184, 224)` in dark and `rgb(146, 64, 14)` in sepia. A mouse click on a fresh page shows none on all three.

**Found, not fixed:** the app's own slider wrapper, `components/ui/Slider.tsx`, has the same blind spot. Its thumb asks for `focus-visible:ring-2`, but the focus is on the input inside, so the EPUB reader's settings sliders draw no ring under the keyboard (measured: the ring layer of the thumb's box-shadow stays transparent). The brief left the `ring-*` controls alone, so it is not changed here; `has-focus-visible:` would fix it the same way.

**Checks run:** the probe in light, dark and sepia, `npm run check` passed. brief-board was not available in this session. **Owner steps:** deploy Atrium (web).
