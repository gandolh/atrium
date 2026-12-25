# Brief 114: Every question that can be called off says Cancel

**Blocked by:** the owner's yes to its drawing on the design board

**Depends on:** none.

**Builder:** Sonnet: two words and one spec.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Before something is deleted, Atrium asks, and the way out is called "Cancel". Two places call it "No": the Jukebox,
and the list of a document's versions. This makes all of them say "Cancel".

`apps/web/src/jukebox/controls.tsx:80-116` is the Jukebox's question, used in `apps/web/src/jukebox/QueuePanel.tsx`
and `apps/web/src/jukebox/PlaylistPanel.tsx`. The version list is `apps/web/src/reader/chrome/VersionPicker.tsx:230`.
The app's word is at `apps/web/src/components/ConfirmDialog.tsx:60`.

## To draw first

- The Jukebox's question in the queue and in a playlist, with "Cancel" for "No", at 390 px and on a wide screen. The
  word is longer: does the pair of buttons stay on one line beside a long song title?
- The version list with "Delete?" and "Cancel" in the row of a version, at 390 px.

## Decisions

All settled. None is open.

- **Only the word changes.** Place, colour and order of the buttons stay, and so does what they do.
- **Stored data stays as it is.**

## Files you OWN

- `apps/web/src/jukebox/controls.tsx`, `apps/web/src/reader/chrome/VersionPicker.tsx`, `apps/web/e2e/removing.spec.ts`

## Files you must NOT touch

- `apps/web/src/components/ConfirmDialog.tsx`

## What to do

1. Change the two words.
2. `apps/web/e2e/removing.spec.ts:112` presses "No": change it to "Cancel".
3. Compare both places with the drawing.

## Acceptance

- `apps/web/e2e/removing.spec.ts` and `apps/web/e2e/document-place.spec.ts` pass.
- No button in `apps/web/src` is named "No" any more.
- Captures of the three places at 390 px and 1280 px match the drawing.
- `npm run check` exits 0.
