# Brief 69: The reader's bar fits on a phone

**Depends on:** none.

**Builder:** Sonnet: three controls move into a popover that exists.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

On a phone, the search button of a PDF can't be pressed. "Zoom out" lies on top of it, and the page field is cut off.

Measured in a touch browser on 2026-12-22, by asking which button lies under the middle of each one:

| Width | PDF | EPUB |
|---|---|---|
| 360 px | Search is under Zoom out, the page field is gone | Search is under Reader settings |
| 390 px | Search is under Zoom out, 18 of the field's 32 px are cut | fits |
| 412 px | Search is under Zoom out, 7 of 32 px are cut | fits |
| 1280 px | the word "Page" loses 21 px | fits |

A PDF with a table of contents has one button more on the left, which was not measured.

`apps/web/src/reader/chrome/ReaderToolbar.tsx:33-39` lays the bar out in three cells. The middle one takes what it
needs, and the two at the sides share the rest. For a PDF the middle one holds six buttons of 44 px, about 285 px of a
390 px screen. So the left cell runs under it and the right cell, which hides what doesn't fit, cuts the page field.

## Decisions

All settled. None is open.

- **Below 640 px, zoom out, zoom in, "Invert colors" and the paged or scrolled switch move into "Reader settings",**
  as rows with their names. The bar keeps Home, Contents, Search, Settings, Convert and the page field, for both
  formats.
- **From 640 px up every button stays where it is.** The bar becomes 896 px wide at most (`max-w-4xl`), so the word
  "Page" fits.
- **The three cells stay,** with the rule that a long chapter name is shortened and never pushes the buttons.

## Files you OWN

- `apps/web/src/reader/chrome/ReaderToolbar.tsx`, `PageModeToggle.tsx`, `SettingsPopover.tsx`
- `apps/web/src/reader/pdf/PdfControls.tsx`, and in `PdfReader.tsx` and `EpubReader.tsx` only what is passed to the
  bar
- `corpus/wiki/reader.md`, the part about the bar

## Files you must NOT touch

- `PageJumpInput.tsx`, the engines' page and zoom code

## What to do

1. Move the controls, then measure at 360, 390, 700 and 1280 px, with a PDF that has a table of contents and one
   without.
2. Take the pictures in light and dark.

## Acceptance

- At 360 px and up, a tap on the middle of each button in the bar hits that button, and the page field is whole. A PDF
  with a table of contents too.
- The four controls work from the popover, and the popover stays open while zooming.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Done. The commit ending in "(brief 69)". How the bar is built now is in [reader.md](../../wiki/reader.md),
"Format-adaptive toolbar".

- **On a phone the bar holds Home, Contents, Search, Settings, Convert and the page field.** Zoom, "Invert colors" and
  the paged or scrolled switch are rows in "Reader settings", which stays open while you use them. An EPUB has the
  switch there only.
- **The left cell is never narrower than its buttons.** With equal sides a table of contents still pushed Search 11 px
  under the settings at 360 px.
- **From 640 px up every button stands in the bar as before,** and the bar is 896 px wide at most. The three cells are
  6 px apart up to 767 px, and 12 px from there on (it was 12 px from 640 px).
- **Not in the brief:** the zoom percentage shows from 896 px on only. Between 640 and 895 px it cut the page field of a
  PDF with a table of contents: 16 of 36 px at 640. It isn't a button. At 640 px the word "Page" in front of the field
  is still cut, less than it was, because `PageJumpInput.tsx` was not to be touched. The settings scroll when the screen
  is lower than they are.
- Measured before and after at 360, 390, 412, 640, 700, 760, 820 and 1280 px with a PDF, a PDF with a table of contents
  and an EPUB. Before, 15 of the 24 had a fault; now the word "Page" at 640 px is the only one, with and without a table
  of contents. `apps/web/e2e/reader-bar.spec.ts` asks the same at twelve widths, also with 1200 pages.
- **Deploy:** the web app only, the owner's.
