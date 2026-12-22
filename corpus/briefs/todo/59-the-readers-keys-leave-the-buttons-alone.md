# Brief 59: The reader's keys leave the buttons alone

**Depends on:** none.

**Builder:** Sonnet: two key handlers.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

In the reader, Space and the arrows turn pages. On a button Space presses the button, and Escape in the page field
changes nothing.

- `apps/web/src/reader/chrome/use-page-nav-keys.ts:11-31` skips text fields only. With the focus on "Contents", Space
  turns the page and the button isn't pressed. Alt+Left, the browser's Back, is swallowed too.
- `apps/web/src/reader/chrome/PageJumpInput.tsx:59` clears the typed number and leaves the field, and leaving it jumps
  to the number, because the handler still holds the old value.
- An EPUB's text has a second handler for the same keys (`apps/web/src/reader/epub/EpubReader.tsx:432-440`), with none of
  these rules. With the focus in the text, Ctrl+Right turned the page in a browser on 2026-12-22.

## Decisions

All settled. None is open.

- **Keys with Alt, Ctrl or the Windows key aren't ours.**
- **Space is left alone on a button, a link and inside an open menu or dialog.** The arrows are left alone only where
  the control uses them.
- **Escape closes the field without a jump.**
- **One function decides whether a key turns a page**, and both handlers use it.

## Files you OWN

- `apps/web/src/reader/chrome/use-page-nav-keys.ts`, `apps/web/src/reader/chrome/PageJumpInput.tsx` and their tests
- `apps/web/src/reader/epub/EpubReader.tsx`, the key handler only

## Files you must NOT touch

- The rest of the reader's engines

## What to do

1. Test each key on the page, in an EPUB's text, on a button, a slider and a field.
2. Repair all three.

## Acceptance

- Space on a button presses it once and the page stays. After typing 40 and Escape the page is the old one.
- `npm run check` exits 0. Deploy step: web only, the owner's.
