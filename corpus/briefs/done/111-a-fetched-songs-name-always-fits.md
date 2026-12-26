# Brief 111: A fetched song's file name always fits

**Depends on:** none.

**Builder:** Sonnet: three arguments and their test, tried with the real program.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A fetched song's file is named after its artist and title, cut to a length that fits. yt-dlp then replaces characters
like `:` and `/` with longer look-alikes, after the cut. A title full of them makes a name the disk refuses, and the
fetch fails.

The template cuts the artist to 50 bytes and the title to 147
(`apps/api/src/features/music-fetch/yt-dlp.service.ts:76`). In the source of the pinned yt-dlp 2026.12.12 the cut
comes first. The cleaning after it turns each of `"`, `*`, `:`, `<`, `>`, `?`, `|`, `/` and `\` into a character of
three bytes, so 147 of them become 441. Read in both sources, not run.

## Decisions

All settled. None is open.

- **Clean first, then cut.** Two fields of our own are filled with `--parse-metadata
  "%(artists.0,uploader)s:file_artist"` and `--parse-metadata "%(track,title)s:file_title"`. `--replace-in-metadata`
  then turns the nine characters into `_` in both, and the template uses `%(file_artist).50B -
  %(file_title).147B.%(ext)s`.
- **The tags aren't touched,** so the song's title and artist in the library stay as they are. Only the name of the
  file on its way to the inbox changes.
- **Rejected: a shorter cut,** which would shorten every normal name, and `--trim-filenames`, which counts characters
  and not bytes.
- **Stored data stays as it is:** no file that is there is renamed.

## Files you OWN

- `apps/api/src/features/music-fetch/yt-dlp.service.ts` (the arguments), `apps/api/test/fixtures/fake-yt-dlp.ts`,
  `apps/api/test/music-fetch.test.ts`
- `corpus/wiki/music-fetch.md` (the point about the name, and "Checked")

## Files you must NOT touch

- `apps/api/src/features/library/`

## What to do

1. Show it with the pinned yt-dlp and a made-up song served from the same machine, with a title of 147 colons and
   slashes. The fetch must fail on the name. Write the message down.
2. Change the arguments. Teach the fake the two options, and its cleaning after the cut, and add a song with such a
   title to the test.
3. Run the made-up song again, and one with a normal title and a colon in it. Write both names onto the page.

## Acceptance

- The made-up song of step 1 failed before and is fetched after, with a name of 255 bytes at most and its full title
  in the library.
- The test "fetches a title and an artist longer than a file name may be" (`apps/api/test/music-fetch.test.ts:132`)
  passes unchanged.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 111)". API only. The owner deploys the server.

- **Shown first, with the pinned yt-dlp 2026.12.12** (its hash is the Dockerfile's) and a made-up song served from the same
  machine, whose title is 147 colons and slashes. The fetch failed: "yt-dlp failed: unable to open for writing: [Errno
  36] File name too long".
- **After the change it is fetched,** as a file of 166 bytes ("Made Up Band - " and 147 underscores), and a server of its
  own imported it with all 147 signs in the title. "Night Walk: Part 2" became "Made Up Band - Night Walk_ Part 2.mp3"
  and kept its colon in the library. A third song had all nine characters in its title and five of them in its artist's
  name: 173 bytes, title and artist whole in the library.
- **The arguments are the brief's:** two `--parse-metadata`, one `--replace-in-metadata`, and the template with the two
  new fields.
- **The fake yt-dlp** reads both options now and turns the nine characters into look-alikes after its cut, as the real one
  does. The new test "fetches a title full of characters that yt-dlp replaces by longer ones" expects
  "AC_DC - " and 147 underscores.
- **Broken three times, and that test failed each time:** the old template (the name is too long for the disk), the artist
  left out of the cleaning ("AC⧸DC"), and the backslash left out of the nine ("⧹" in the name).
- "Fetches a title and an artist longer than a file name may be" passes unchanged.
- **Checks:** the whole `music-fetch.test.ts` (36), `check:fast` and `check:conventions`. The full `npm run check` runs once
  for the briefs 111, 113 and 112, and its result is in brief 112's outcome.
- **Not run:** a fetch from the real YouTube, and the image build.
