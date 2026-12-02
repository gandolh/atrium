# Brief 33: The Jukebox queue is numbered and scrolls, the bot card keeps its height, the playlist scrolls, and the narrative line goes

**Depends on:** 32 (run the diagnosis first; this brief does not wait for its fix).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Drop the narative line of Every song in the library, in the order the bot plays them.
Added songs join the library for everyone. For queue add prefix of 1. 2. 3. , etc. Also make it scrollable. THe bot
card should not expand vertically. I think scroll will be needed for playlist too. Or even pagination."

What the Jukebox page does today:

- [PlaylistPanel.tsx](../../../apps/web/src/jukebox/PlaylistPanel.tsx) prints, under its heading, "Every song in the
  library, in the order the bot plays them. Added songs join the library for everyone." The list below is every song,
  with a filter field, as one long `<ol>` that grows the page.
- [QueuePanel.tsx](../../../apps/web/src/jukebox/QueuePanel.tsx) renders the queue as an `<ol>` without visible
  numbers (the list markers are reset by the stylesheet) and lets it grow without limit.
- [JukeboxPage.tsx](../../../apps/web/src/jukebox/JukeboxPage.tsx) puts the bot's card (`NowPlaying`) and the queue
  side by side at 1024 px and up (`lg:grid-cols-2`). Grid items stretch, so a long queue stretches the card.
- `TrackArt` in [controls.tsx](../../../apps/web/src/jukebox/controls.tsx) loads every row's cover at once.

The narrative line is not one of the rows in `corpus/todos/unslop-the-ui.md`; it is dropped here on the owner's word.

## Decisions

All settled. None of them is open.

- **The line goes**, with nothing in its place: the heading, the count and Add songs say enough.
- **Numbered queue**: each entry starts with its place, "1.", "2.", "3.", in tabular figures, `ink-variant`, in a
  fixed-width column so titles line up past 9 and 99. The `<ol>` keeps its list semantics.
- **The queue scrolls inside its card**: the list has a maximum height (about the bot card's height at 1024 px and up,
  half the viewport's height below that) and scrolls within it. Moving an entry keeps it in view.
- **The bot card keeps its own height**: the two-column grid aligns its items to the top, so the queue's length never
  stretches the card.
- **The playlist scrolls too, without pagination**: the list has a maximum height of 60 percent of the viewport and
  scrolls inside its card, with the filter field above it staying in place. Music players (Spotify, Apple Music) scroll
  long lists, and pages would break the reading of the list as the order the bot plays. Covers in both lists load
  lazily (`loading="lazy"` on `TrackArt`'s image), so a long library does not fetch every cover at once.
  Controller's call (owner may overrule): scroll over pagination; the live library's size is unknown to the brief's
  writer, and this works for both a short and a long list.
- **On a phone**, an inner scroll area that reaches its end hands the scroll back to the page (no
  `overscroll-behavior: contain`), so the page never feels stuck; each list stays shorter than the screen so the page
  can always be scrolled past it.

## Files you OWN

- `apps/web/src/jukebox/PlaylistPanel.tsx`, `apps/web/src/jukebox/QueuePanel.tsx`,
  `apps/web/src/jukebox/JukeboxPage.tsx` (the grid's alignment), `apps/web/src/jukebox/controls.tsx` (`TrackArt`'s
  loading only)
- `corpus/`: the outcome, `log.md`, a line in `wiki/jukebox.md`

## Files you must NOT touch

- The API, just-a-bot, `NowPlaying.tsx` beyond what the alignment needs, the upload zone.

## Steps

1. Seed the dev app with 60 songs and a queue of 15 (the API's queue routes, signed in as a member; a Player row needs
   the bot, so seed one through the test harness's helpers or a local SQL insert into the dev database). Before shots
   at 1280x800 light and 390x844 dark into `corpus/verify/<date>-jukebox-lists/`.
2. The line out, the numbers, the queue's scroll, the grid alignment.
3. The playlist's scroll and lazy covers.
4. After shots, the same seed and sizes, plus each list scrolled to its end.

## Acceptance

- [ ] The narrative line is gone.
- [ ] The queue shows 1. to 15. and scrolls inside its card; the bot card's height does not change with the queue.
- [ ] The playlist scrolls inside its card, the filter stays above it, and covers below the fold load only when
      scrolled near.
- [ ] On a 390x844 phone both lists scroll and the page scrolls past them.
- [ ] Light, sepia and dark checked.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): drop the narrative line, number and scroll the queue, keep the bot card from growing, scroll
  or paginate the playlist. Scroll over pagination, the list heights and lazy covers are the controller's calls.
