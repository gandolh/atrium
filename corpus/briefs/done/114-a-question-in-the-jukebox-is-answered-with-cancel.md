# Brief 114: Every question that can be called off says Cancel

**Drawing:** design/114-a-question-in-the-jukebox-is-answered-with-cancel/, approved 2026-12-25. Where a number here
and the drawing differ, the drawing wins.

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

## As drawn

- The question in the queue, in a playlist and in the version list, on a phone and on a wide screen, each with
  "Cancel".

## Decisions

All settled. None is open.

- **The word changes, and two widths with it.** The longer word alone breaks "Version 2" into two lines, and at 430 px
  it squeezes a playlist's title into a column of letters. So the version list gets 32 px wider, and in a playlist the
  title keeps at least 160 px while the question is open. The same fault is there today at 412 px, and goes too.
- **The colour and the order of the buttons stay,** and so does what they do. The buttons stay 24 px high.
- **Stored data stays as it is.**

## Files you OWN

- `apps/web/src/jukebox/controls.tsx`, `apps/web/src/jukebox/PlaylistPanel.tsx` (the title's least width),
  `apps/web/src/reader/chrome/VersionPicker.tsx`, `apps/web/e2e/removing.spec.ts`

## Files you must NOT touch

- `apps/web/src/components/ConfirmDialog.tsx`

## What to do

1. Change the two words and the two widths.
2. `apps/web/e2e/removing.spec.ts:112` presses "No": change it to "Cancel".
3. Compare both places with the drawing.

## Acceptance

- The built page is captured beside the pictures in `design/114-a-question-in-the-jukebox-is-answered-with-cancel/`,
  and the outcome names every difference.
- At 360, 390, 412, 430 and 1280 px "Version 2" stands on one line, and a long song title in a playlist takes no more
  lines with the question open than the drawing shows.
- `apps/web/e2e/removing.spec.ts` and `apps/web/e2e/document-place.spec.ts` pass.
- No button in `apps/web/src` is named "No" any more.
- Captures of the three places at 390 px and 1280 px match the drawing.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 114)". Web only, the owner deploys it.

- **As the Decisions say:** both places say "Cancel", the list of versions is 320 px wide (288 before), and in a playlist
  the title keeps at least 160 px while the question is open. Colour, order and the 24 px of the buttons are as they were.
- **The built page is the drawing.** Captured at 360, 390, 412, 430 and 1280 px with the same invented songs and document,
  all 15 pictures (queue, playlist, long title, versions) are the same as the ones the drawing was made from, pixel for
  pixel. No difference to name. No button in `apps/web/src` is named "No" any more.
- **The long title** (90 letters) with the question open, in px:

| Width | Title before | Title now | The row before | The row now |
|---|---|---|---|---|
| 360, 390 | 3 lines | 3 lines | 121 | 121 |
| 412 | 43 lines, 18 wide | 3 lines, 306 wide | 1085 | 121 |
| 430 | 19 lines, 36 wide | 2 lines, 324 wide | 493 | 101 |
| 1280 | 1 line | 1 line | 57 | 57 |

- **Tests** in `apps/web/e2e/removing.spec.ts`: the Jukebox case presses "Cancel", and two cases are new. All three failed
  on the old code, because there was no "Cancel". Each rule was then broken once in a scratch copy:

| Test | Break | Message |
|---|---|---|
| the question beside a song leaves its title room | the title has no least width | 430 px: expected <= 3 lines, received 57 |
| deleting a version asks first, on the one line the version has | the list is 288 px wide | 360 px: expected 1 line, received 2 |
| the same | the button says "No" | no button "Cancel" |

- **Checks:** `removing.spec.ts` (5) and `document-place.spec.ts` (47) pass with one worker, `check:fast` and
  `check:conventions` exit 0. The full `npm run check` runs once for the briefs 114 to 118, and its result is in brief
  118's outcome. Not run: the other browser specs, a real phone.
