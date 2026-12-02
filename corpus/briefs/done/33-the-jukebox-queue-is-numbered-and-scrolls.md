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

## Outcome (2026-12-02)

Built in commit ae789ea.

- **Seed:** 60 generated MP3s (2 s tones, distinct titles and artists, every third with a cover) uploaded through the
  app; one Player row inserted by SQL into the scratch database; a queue of 15 through the queue route.
- **Changes:** the narrative line is gone. The queue rows start with "1." to "15." in a fixed `w-7` right-aligned
  column, `ink-variant`, tabular figures, `aria-hidden` (the `<ol>` keeps the list semantics). The queue list has
  `max-h-[50vh]`, `lg:max-h-[22rem]` and scrolls; moving an entry scrolls it into view (`block: "nearest"`; moving song
  56 down six places kept it inside the list). The grid has `items-start`: the bot card is 380 px at 1280x800 with 15
  queued (it was stretched to 1144 before). The playlist list has `max-h-[60vh]` and scrolls under its filter and
  header. `TrackArt`'s image has `loading="lazy"`. `NowPlaying.tsx` is untouched.
- **Lazy covers:** the browser's network log showed 19 of the 20 distinct covers requested at load at 1280x800, and 15
  at 390x844 (21 before, counting repeats); all 20 after the playlist was scrolled to its end. Chromium's lazy
  threshold is several screens, so a list this short loads most covers up front; a long library defers the rest.
- **Phone (390x844):** the queue is 422 px and the playlist 506 px, both under the screen. Forty wheel ticks over the
  queue scrolled it to its end, then moved the page on (scrollY 540 to 1045). Over the playlist the list scrolled to its
  end; the page was already at its bottom (the playlist is the last block), so there was nothing left to scroll.
- **Themes:** light, sepia and dark at 1280x800 and 390x844, shots in `verify/2026-12-02-jukebox-lists/` (before: 1280
  light, 390 dark; after: all six, plus each list scrolled to its end).
- **Checks:** `npm run check` exit 0 (the Jukebox long-poll and Look up tests did not fail). `bash corpus/lint.sh` exit 0.
- **Owner step:** `node cli.ts atrium deploy` (web only).
