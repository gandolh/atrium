# Brief 54: A music page to search, pick and fetch

**Blocked by:** the owner's go.

On 2026-12-21 the owner asked for this page as the last of the music briefs and kept it blocked themselves.

**Depends on:** briefs 51 and 52. Brief 53 for Spotify links; without it a Spotify link shows brief 52's refusal.

**Builder:** Opus: three API routes, a job list, and a page under the design gate.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 ([D65](../../wiki/decisions.md)). The owner's words: "in atrium to enter urls or names, search,
select and download".

## Context

After briefs 51 and 52, a song is fetched only from a command line (`fetch-music.js`) and imported by the inbox's
pass. This page puts the same fetch in the app: type a name or paste a link, see what matches, tick the songs and
fetch them.

Checked 2026-12-21: YouTube Music's songs search, listed flat
(`yt-dlp --flat-playlist --playlist-end 5 --print "%(title)s | %(id)s" "<search URL>#songs"`), returns titles and
ids quickly but no artist. The artist, album and length come from each result's own page, one request per result.

## What it does

- One field takes a name or a link, with Search.
- A name lists up to 10 results from YouTube Music's songs search: title, artist, album, length and a small picture.
- A YouTube link shows that one video as one result. A Spotify link, after brief 53, shows its tracks or its title
  (question 3).
- Each result has a box to tick; Fetch sends the ticked ones. They run one at a time, as brief 52's fetch, then the
  inbox's pass imports each. The page lists this session's fetches with their state: waiting, fetching, imported,
  failed (with the reason). It polls every 1 to 2 seconds while one is open, as the compile status does.
- API: `POST /music/search`, `POST /music/fetches`, `GET /music/fetches`. The `jukebox` role gets 403 on all three,
  and a test proves it.
- The design gate: the checklist in [design.md](../../wiki/design.md), all three themes, phone and desktop.

## Open questions

Taste calls, to ask the owner when they unblock it, one at a time:

1. Where the page lives: an item in the rail, a part of the Jukebox page, or behind the home grid's upload.
2. Whether a result plays a short preview before it is fetched.
3. A Spotify album or playlist link: list its tracks to pick from (read from Spotify's public embed page, which is
   scraping: on 2026-12-21 a track's page gave its title and artist, an album's its 12 tracks), or one row that
   fetches them all.

## Files you OWN

- `apps/api/src/features/music-fetch/` (the routes, the search, the job list)
- `apps/web/src/` (the page, its route and its place in the shell)
- `packages/shared/src/` (the routes' contract)
- `apps/api/test/`, `apps/web/` tests
- `docs/`, `corpus/wiki/music-fetch.md`, `corpus/log.md`

## Files you must NOT touch

- The inbox code, the upload, the Jukebox, vps-deploy

## Acceptance

- [ ] `npm run check` passes, with API tests for the three routes (a fake yt-dlp), the 403 for the `jukebox` role and
      a refused link.
- [ ] With `npm run dev`: a name lists results, two ticked results are fetched and appear on the home grid, and a
      bad link shows its reason.
- [ ] The design checklist, screenshots at 1280 and 390 wide in light and dark.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` (the web app and the API both change).

## Owner decisions

- 2026-12-21, owner: the page is the last brief and stays blocked until they say go.
