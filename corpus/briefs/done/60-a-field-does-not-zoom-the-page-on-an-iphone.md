# Brief 60: A field does not zoom the page on an iPhone

**Depends on:** none.

**Builder:** Sonnet: one token.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

Safari on an iPhone zooms the page when a field's text is smaller than 16 px, and the person has to zoom out again
each time.

These fields are `text-sm`, 14 px, all under `apps/web/src/`: `auth/AccountSettings.tsx:74`,
`library/LookupDialog.tsx:24`, `profiles/ManageProfiles.tsx:135,261`, `routes/discover.tsx:127`,
`reader/chrome/SearchPanel.tsx:110`, `jukebox/PlaylistPanel.tsx:79`, `notes/NotesList.tsx:649`,
`components/QuietSelect.tsx`, `reader/chrome/PageJumpInput.tsx`, `jukebox/NowPlaying.tsx:198`,
`latex/LatexFileTree.tsx:353`. Orangery, Almanac and
Shelfmark have a 16 px size for fields on a phone.

## Decisions

All settled. None is open.

- **One token for a field's text on a phone, 16 px**, used by all of them below the phone breakpoint. On a desktop
  nothing changes.
- **The page's own zoom stays allowed.**

## Files you OWN

- The files above and the stylesheet

## Files you must NOT touch

- The reader's own page text, and the text box in a note, whose size follows the page

## What to do

1. Search for every other `input`, `textarea` and `select` below 16 px.
2. Add the token and use it.

## Acceptance

- At 390 px wide every field but a note's text box computes to 16 px, and at 1280 px to what it is today.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Done. The commit ending in "(brief 60)".

- One token, `--text-input-phone` (16 px), used by every field below the 821 px breakpoint.
- Two fields beyond the list: the hex colour field of the note's colour picker, and the LaTeX source editor, which is
  not an `input` but takes typing and was 13.5 px. It reads `--source-text-size`, set on a phone only.
- At 1280 px every field walked computes to what it did before.
- Tests: `apps/web/e2e/field-size.spec.ts` opens the fields at 390 px. It needs a running server. The Jukebox's song
  filter and the profile and file rename fields are not opened; they share the classes of fields that are.
- **Deploy:** web only, the owner's.
