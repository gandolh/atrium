# Brief 52: yt-dlp fetches a song by name or YouTube link

**Depends on:** brief 51 (the inbox and `scanInbox()`).

**Builder:** Opus: a pinned binary in the image, a child process fed by what a person types, and a command.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 ([D65](../../wiki/decisions.md)). The page to search and pick (brief 54) waits for the owner; until
then this brief's command is how a song is fetched.

## Context

A command fetches one song, named or linked on YouTube, with yt-dlp, turns it into an MP3 with ffmpeg and
writes it into brief 51's inbox, which imports it. Spotify links are refused until brief 53.

Checked on 2026-12-21 in `node:26.15.0-bookworm-slim`, this image's base, with no cookies and no account:

- yt-dlp 2026.12.12, the release's `yt-dlp` file run by Python 3.11, passes YouTube's script checks with
  `--js-runtimes node`. Node 26 is already in the image, so Deno isn't needed.
- A name searched on YouTube Music's songs tab
  (`https://music.youtube.com/search?q=Vama+Veche+Perfect+fara+tine#songs`) lists the song first, and the song's page
  carries artist, track, album and year (Vama, Perfect Fără Tine, Perfect Fără Tine, 2013).
- The whole fetch below, run for the name "Kevin MacLeod Monkeys Spinning Monkeys" (a Creative Commons track),
  wrote a 185 kbps MP3 that Atrium's `music-metadata` reads as title "Monkeys Spinning Monkeys", artist "Kevin
  MacLeod", album, year and a JPEG cover. YouTube Music listed two artist credits (`['Kevin MacLeod', 'Kevin']`),
  which yt-dlp joins into "Kevin MacLeod, Kevin"; `--parse-metadata` keeps the first. For a plain YouTube video,
  which has no artist list, the empty default leaves the uploader as the artist ("Kevin MacLeod Archive").
- `-x --audio-format mp3 --audio-quality 2 --embed-metadata --embed-thumbnail --convert-thumbnails jpg` on a Creative
  Commons track (Kevin MacLeod, "Monkeys Spinning Monkeys") wrote a 182 kbps MP3 with its title, artist, date and
  cover.
- Debian 12's `ffmpeg` (5.1) adds 219 MB on top of calibre. Without it yt-dlp keeps YouTube's audio as it comes (AAC
  in a DASH m4a, or Opus in WebM), which Atrium doesn't take.

## Decisions

All settled. None is open.

- **The image.** The prod stage's `apt-get install` gains `ffmpeg` and `python3` (calibre pulls Python already; name
  it, since yt-dlp needs it). yt-dlp comes from the release's `yt-dlp` file into `/usr/local/bin/yt-dlp`, pinned by
  `ARG YTDLP_VERSION=2026.12.12` and its SHA-256
  `64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf` (from the release's `SHA2-256SUMS`, checked
  2026-12-21). The build fails on a mismatch.
- **Updating yt-dlp** is a version and checksum bump in the Dockerfile, then a server deploy. YouTube breaks old
  releases every few weeks (six releases from 2026-08-19 to 2026-12-12), so a fetch that fails with yt-dlp's
  extractor error says "yt-dlp may need an update" in its message.
- **What the input means**, a pure function in a new `features/music-fetch/`:
  - a URL on `youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com` or `youtu.be`: that one video;
  - a URL on `open.spotify.com`, or a `spotify:` URI: refused with "Spotify links wait for spotify-dl";
  - any other URL: refused;
  - anything else is a name: the first result of YouTube Music's songs search for it.
- **No shell, no option injection.** yt-dlp runs through `spawn` with an argument array, and the URL comes after
  `--`. A name only ever appears inside the search URL this code builds.
- **The fetch:** `yt-dlp --js-runtimes node --no-playlist --playlist-items 1 -f bestaudio -x --audio-format mp3
  --audio-quality 2 --parse-metadata "%(artists.0|)s:(?P<meta_artist>.+)" --embed-metadata --embed-thumbnail
  --convert-thumbnails jpg --no-progress --print after_move:filepath
  -o "<inbox>/.incoming/<job id>/%(artists.0,uploader)s - %(track,title)s.%(ext)s" -- <url>`.
  On success the MP3 moves to the inbox's top level (a rename on the same filesystem), the job folder goes, and a
  fetch running in the server calls `scanInbox()`. After 10 minutes the process is killed and its folder removed.
  One fetch at a time per process.
- **The command:** `apps/api/src/scripts/fetch-music.ts`, compiled to `dist/scripts/` like `seed-user.ts`. Here:
  `npm run music:fetch -w @ebook-reader/api -- "<name or link>"`. In the image:
  `node apps/api/dist/scripts/fetch-music.js "<name or link>"`; vps-deploy task 69 documents running it in the
  deployed container.
  It prints the file it wrote; the server's next inbox pass imports it.
- **Config:** `YTDLP_PATH` in `config.ts`, default `yt-dlp`.
- **No cookies, no account.** The 2026-12-21 check needed none. If YouTube starts asking to sign in, that is a new
  brief, with a throwaway Google account, never the owner's.

## Files you OWN

- `infrastructure/Dockerfile` (the prod stage)
- `apps/api/src/features/music-fetch/` (new), `apps/api/src/scripts/fetch-music.ts` (new)
- `apps/api/src/config.ts` (`YTDLP_PATH`), `apps/api/package.json` (the `music:fetch` script)
- `apps/api/test/` (new tests and their fake yt-dlp)
- `.env.example`, `docs/getting-started.md` (fetching locally needs Python 3, ffmpeg and yt-dlp on the PATH)
- `corpus/wiki/music-fetch.md` (new: how a fetch works, the update routine, what was checked), `corpus/log.md`

## Files you must NOT touch

- `apps/web/`, the inbox code from brief 51 (call it, don't change it), other features, vps-deploy

## Steps

1. The Dockerfile: the two packages and the pinned, checked yt-dlp.
2. `features/music-fetch/`: classify the input, build the arguments, run the process, move the file, clean up.
3. The command and the npm script.
4. Tests, with a fake yt-dlp on `YTDLP_PATH` (a small script):
   - the classification table above, including a Spotify link, another site's link and a name that starts with `-`;
   - the arguments: the URL after `--`, no shell;
   - a fake that writes a fixture MP3 to the `-o` path and prints it: the MP3 ends in the inbox's top level, and
     `.incoming/<job id>` is gone;
   - a fake that exits 1 with an extractor error: the message names a yt-dlp update, the folder is gone;
   - a fake that never ends: killed at the timeout (shortened for the test), the folder gone.
5. The real check, without building an image: in `docker run node:26.15.0-bookworm-slim` with `python3` and `ffmpeg`
   installed by `apt-get`, the pinned yt-dlp and the compiled API mounted, and `INBOX_DIR` on a mounted scratch
   folder, run the command for `Kevin MacLeod Monkeys Spinning Monkeys`, a Creative Commons track. Write the file
   name, size, bitrate and tags in the outcome note.

## Acceptance

- [ ] `npm run check` passes.
- [ ] The tests in step 4 pass.
- [ ] Step 5 wrote an MP3 with an artist tag and a cover into the scratch inbox.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- After vps-deploy task 69: `node cli.ts atrium all` (the image is rebuilt with ffmpeg and yt-dlp), then
  fetch a song as vps-deploy task 69's docs say. It shows on the home grid within a minute.

## Owner decisions

- 2026-12-21, owner: fetch with yt-dlp and spotify-dl, inside Atrium, no new service. spotify-dl is brief 53.

## Outcome (2026-12-22)

Built in 33232dc (the image), dd3e351 (the fetch), d1782cd (the command), 5dbd4ad (tests), 21ed8b0 and a7c84c6 (when a
failure suggests an update) and 4e37c88 (docs). How it behaves is on [wiki/music-fetch.md](../../wiki/music-fetch.md).

- **Checks:** `npm run check` exit 0 (typeset 647, API 257 from 225, web 18). `bash corpus/lint.sh`. The Dockerfile's
  yt-dlp line, run as written in `node:26.15.0-bookworm-slim`: exit 0 with the pinned checksum, 1 with a wrong one.
- **The real fetch**, in that base with the compiled command, run as `node`: "Kevin MacLeod Monkeys Spinning Monkeys"
  wrote `Kevin MacLeod - Monkeys Spinning Monkeys.mp3`, 2,929,988 bytes, 185 kbps, 125 s, in 15 seconds. Title and album
  "Monkeys Spinning Monkeys", artist "Kevin MacLeod", year 2023, a JPEG cover (38 KB). Its job folder was gone. Stopped
  half way, a second fetch left no process and no folder.
- **Where it goes past the brief:** yt-dlp is killed with everything it started, and gets five environment variables
  instead of the server's. The file's time is set back a minute, so the next pass takes it. Leading dots are dropped
  from its name, and it never overwrites a waiting file. The command stops the fetch on Ctrl-C.
- **Where it differs:** nothing in the server starts a fetch yet, so nothing calls `scanInbox()` after one; brief 54's
  route does that. A second fetch is refused, not queued. The timeout test moves a fake clock by the real 10 minutes
  instead of shortening the timeout.
- **Not tested:** an image build, a search that finds nothing on the real YouTube, and a file name over 255 bytes.

**Owner steps:** after vps-deploy task 69, `node cli.ts atrium all`, not `server`: the web client changed in brief 51.
Then fetch a song as vps-deploy task 69's docs say. A later yt-dlp bump alone needs only `server`.
