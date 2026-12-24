# Brief 64: A music fetch leaves nothing behind and takes long names

**Depends on:** none. If task 54 is being built, fold this into it.

**Builder:** Sonnet: a sweep at the start and one template.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

The song fetch cleans up after itself, whatever ends it, and a long title doesn't stop it.

The [todo](../../todos/a-music-fetch-leaves-nothing-behind-and-takes-long-names.md) has two gaps that brief 52's
builder saw. A fetch works in `.incoming/<job id>/` in the inbox and deletes the folder when it ends. After a hard
kill the folder stays. And yt-dlp's name for the file has no limit, while Linux allows 255 bytes, so a title of about
90 Chinese characters makes the fetch fail.

## Decisions

All settled. None is open.

- **At the start, before the first look at the inbox,** the server deletes job folders older than the fetch's limit of
  10 minutes. It touches only folders directly in `.incoming/`.
- **yt-dlp cuts the title itself, by bytes**, in the output template. The builder takes the exact form from its
  documentation for the pinned version. 200 bytes leave room for the id and the ending.
- **The song's title in the library isn't cut.** It comes from the tags.

## Files you OWN

- The music fetch and the inbox's start, with their tests

## Files you must NOT touch

- `apps/api/src/features/library/convert.service.ts`

## What to do

1. Test the sweep with an old folder, a new one and a link that points outside.
2. Set the template, and try it once with a title of 120 such characters.

## Acceptance

- Only the old folder goes, and the link's target is untouched. The long title is fetched and shows in full.
- `npm run check` exits 0. Deploy step: `all`, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 64)". Needs the `all` deploy, the owner's.

- **The server removes a killed fetch's folder at its start,** before it listens and so before the first inbox pass: a
  folder directly in `.incoming/`, named like a job, older than 10 minutes. A link is left alone.
- **yt-dlp cuts the name,** `%(artists.0,uploader).50B - %(track,title).147B.%(ext)s`. The brief's 200 bytes are split
  between the two, because an artist alone can be long, and the job id put in front of a second copy then still fits.
- **The title was tried with the pinned yt-dlp 2026.12.12,** fed a made-up song from the same machine: 120 Chinese
  characters gave a 166-byte name, and the imported title had all 120.
- **Tests:** the sweep with an old folder, a new one, a link that points outside and one inside the old folder; a fetch
  whose artist and title are both too long, with the fake yt-dlp cutting as the template says. It failed with the old
  template. The age, the folder and the name rules were each broken once, and a test failed for each.
- The checked conversion model covers `server.ts`; none of its steps changed. It was run again and synced.
- Not checked: a title whose characters yt-dlp's sanitizer makes longer after the cut (`/`, `:` and the like become
  three bytes each).
