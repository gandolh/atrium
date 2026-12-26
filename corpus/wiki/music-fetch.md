---
summary: The music fetch (D65) — one song by name or YouTube link, through yt-dlp and ffmpeg, into the inbox as an MP3. What the input means, how the process is run and stopped, how the file reaches the inbox, what each failure says, how to update the pinned yt-dlp, and what was checked against YouTube.
updated: 2026-12-26
---

# The music fetch

One command gets one song into the [inbox](inbox.md), which imports it ([D65](decisions.md); the words are in
[glossary-fetch.md](glossary-fetch.md)). The user's side is in
[getting-started.md](../../docs/getting-started.md#fetching-a-song). The code is
[`features/music-fetch/`](../../apps/api/src/features/music-fetch/fetch.service.ts) and the command
[`scripts/fetch-music.ts`](../../apps/api/src/scripts/fetch-music.ts). No route or page starts a fetch yet
([brief 54](../briefs/blocked/54-a-music-page-to-search-pick-and-fetch.md)).

## What the input means

[`request.ts`](../../apps/api/src/features/music-fetch/request.ts):

| Input | Meaning |
|---|---|
| a `https:` or `http:` link whose host is `youtube.com`, `www.`, `m.` or `music.youtube.com`, or `youtu.be` | that video; the first one of a playlist link |
| a link on `open.spotify.com`, or a `spotify:` URI | refused: "Spotify links wait for spotify-dl" ([brief 53](../briefs/blocked/53-spotify-dl-fetches-spotify-links.md)) |
| any other link | refused, naming the host |
| anything else | a name: the first result of YouTube Music's songs search |

A link is what starts with a scheme and `://`. `new URL` alone can't tell, because it also parses "Metallica: One".

## A run

[`yt-dlp.service.ts`](../../apps/api/src/features/music-fetch/yt-dlp.service.ts) spawns `YTDLP_PATH` with an argument
array, no shell, and the address after `--`. A name only appears encoded inside the search address. One fetch runs at
a time per process.

- **Its environment is five variables** (`PATH`, `HOME`, `LANG`, `LC_ALL`, `TMPDIR`), not the server's: yt-dlp runs
  YouTube's own scripts in Node, and the server's environment holds Atrium's key at Ward.
- **It leads a process group**, and the whole group is killed after 10 minutes or when the caller stops the fetch.
  Killing yt-dlp alone would leave its ffmpeg writing. The group doesn't get the terminal's Ctrl-C, so the command
  passes SIGINT and SIGTERM on.
- **It writes in `.incoming/<job id>/`** inside the inbox, which the pass skips. The folder is removed whatever
  happens, except when the process running the fetch is killed outright. The server's next start removes the job
  folders older than the 10 minutes a fetch may take, before the first inbox pass.
- **The file's name is cleaned first and cut after.** The template takes two fields of our own, `file_artist` and
  `file_title`, copied from the artist (or the uploader) and the title with `--parse-metadata`.
  `--replace-in-metadata` turns each of `"`, `*`, `:`, `<`, `>`, `?`, `|`, `/` and `\` in them into `_`. Then yt-dlp
  cuts them to 50 bytes of the artist and 147 of the title (`%(…).147B`), whole characters only, which leaves room for a
  job id in front. The order matters: yt-dlp replaces those nine characters by itself too, with look-alikes of three
  bytes, but only after the cut, so a title full of them made a name the disk refused. The tags, and so the song's title
  and artist in the library, are neither cleaned nor cut.
- **Then the MP3 moves to the inbox's top level.** Its modification time goes back a minute first, or the pass would
  leave it for later as a file still being copied. Leading dots are dropped (yt-dlp keeps the one in ".38 Special", and
  the inbox skips dot names), and a file of the same name that is waiting is kept, the new one taking the job id as a
  prefix.

The command never asks for a pass: the server's timer does that, and two processes scanning would import a file twice.
A fetch started inside the server follows a success with `scanInbox(log)`.

## When it fails

The message carries yt-dlp's own last error. "yt-dlp may need an update" is added when YouTube's side failed: an error
from an extractor or the search, or a 403 on the audio, but not when YouTube couldn't be reached. A search that finds nothing ends with no error, so a name that
surely exists and "YouTube has no song by that name" can be the same sign.

## Updating yt-dlp

YouTube breaks old releases every few weeks.

1. Take the new version and the SHA-256 of the file named `yt-dlp` from that release's `SHA2-256SUMS`.
2. Set `YTDLP_VERSION` and `YTDLP_SHA256` in [`Dockerfile`](../../infrastructure/Dockerfile). The build fails if they
   don't match.
3. `node cli.ts atrium server` rebuilds the image.

It needs Python 3.11 or later (Debian 12 has 3.11) and Node, which it uses for YouTube's scripts.

## Checked

2026-12-22, yt-dlp 2026.12.12 and ffmpeg 5.1.9 in the image's base, no cookies and no account: "Kevin MacLeod Monkeys
Spinning Monkeys" (Creative Commons) took 15 seconds and wrote a 185 kbps MP3 with title, artist, album, year and a
JPEG cover. Stopped half way, it left no process and no folder.

2026-12-24, the same yt-dlp on this side of the network, given a made-up song served from the same machine with a title
of 120 Chinese characters: the file's name was 166 bytes and the imported title had all 120.

2026-12-26, the same way, with a title of 147 colons and slashes. With the cut before the cleaning the fetch failed:
"unable to open for writing: [Errno 36] File name too long". With today's arguments the file is
"Made Up Band - ___….mp3", 166 bytes with 147 underscores, and the imported title has all 147 signs. A normal title,
"Night Walk: Part 2", makes "Made Up Band - Night Walk_ Part 2.mp3" and keeps its colon in the library.
