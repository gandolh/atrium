---
summary: How the profile on the screen and the one the server answers for stay the same (2026-12-23) — the switch that waits for the server, the pick without a network and the requests that wait behind it, what a second tab does, and whose place an open book, song or video keeps. Read before touching lib/auth.ts, the progress writes or a page that belongs to one profile.
updated: 2026-12-23
---

# One profile, on the screen and on the server

The server keeps one active profile per signed-in browser (`profile_selections`), and answers for that one. Requests
don't name a profile (D35), except a progress write, whose body does. The web app keeps its own idea of the profile in
`apps/web/src/lib/auth.ts` and in localStorage. This page is about the two staying equal.

## The switch

- **`switchProfile` always asks the server first,** also for the profile the picker has marked. After a day without use
  the picker marks the default one, whoever was active on the server. A refusal (a 4xx) is shown.
- **Without an answer the marked profile can still be picked,** so downloaded books stay readable. From then on every
  request waits until the server has heard of the profile: `tellBeforeOthers` puts the activation in front of them
  (`setBeforeOthers` in `api-client.ts`), and the `online` event sends it at once. When the server still can't be
  reached, the waiting request fails like any other without a network, and the next one tries again.
- **A start does the same** with the profile it remembers, because the tab may have been closed before the network was
  back. The activation goes out together with `GET /profiles`, so a start doesn't take longer.
- **A lost answer may have been a switch,** so the profile on the screen is told again and everything asked for in
  between is thrown away and read again.
- `GET /profiles`, the activation and a progress write that names its profile don't wait (`goesFirst`). So the last
  place of a page that closes still leaves.

## The other tabs

The stored profile id changes when a profile is picked, and its `storage` event reaches the other tabs
(`followSwitch`). They empty the query cache, which drops the answers still on their way, take the profile over and tell
the server too, before their next request: the tab that switched may not have reached it, and hearing it twice does no
harm. An id that was removed means a sign-out or a deleted profile: the tab reads the list again.

- **An open note or LaTeX project goes back to its list.** `NoteEditor` and `LatexEditor` remember the profile they were
  opened with, and draw the way back instead of the editor in the same render, so nothing of the old profile's is asked
  for again. What wasn't saved is in the browser's copy under its owner and is offered there. No save goes out once the
  profile has changed, also not one that was waiting.
- **A book, a song or a video stays open,** and its progress writes name the profile it was opened with
  (`loadedProfileId` in the reader's store, `profileId` in the playback store). Once a book is closed, the next opening
  asks for the new profile's place. A player whose write is answered with 404 stops sending.
- **A song in the dock is the next person's from when they open it.** It starts at their own place, and what the first
  one heard until then is saved to them.

## What can still go wrong

Two tabs can switch, or one start while another switches, so that the server hears A then B and the browser stores B
then A. Then the screen says A and the server B until the next switch or start. It takes two clicks within one request.

`apps/web/e2e/profile-switch.spec.ts` walks all of this in a browser.
