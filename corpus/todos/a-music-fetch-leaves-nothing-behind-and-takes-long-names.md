---
title: A music fetch cleans up after a hard kill and takes long names
created: 2026-12-22
status: promoted
tags: [music-fetch, server]
---

# A music fetch cleans up after a hard kill and takes long names

Promoted to [brief 64](../briefs/todo/64-a-music-fetch-leaves-nothing-behind-and-takes-long-names.md) on 2026-12-22.

Two gaps brief 52's builder saw in the song fetch ([music-fetch.md](../wiki/music-fetch.md)), neither seen by a user yet:

- **A hard kill leaves its folder.** A fetch writes into `.incoming/<job id>/` in the inbox and deletes the folder when
  it ends, also on Ctrl-C and SIGTERM. A SIGKILL or a container stopped mid-fetch leaves it, and nothing sweeps it. At
  start, before the first inbox pass, delete job folders older than the fetch's 10-minute limit.
- **A long title can pass 255 bytes.** yt-dlp's output template has no length limit, and a name of about 90 Chinese or
  Japanese characters is longer than a Linux file name may be, so that fetch would fail. yt-dlp can cut a field to a
  number of bytes in the template itself. Check its documentation for the exact form, and test it with such a title.

Fold both into brief 54 if it is built first: a server that fetches is the one that gets stopped mid-fetch.
