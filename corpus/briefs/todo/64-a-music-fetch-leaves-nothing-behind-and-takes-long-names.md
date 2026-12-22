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
