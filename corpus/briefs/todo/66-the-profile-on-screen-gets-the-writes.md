# Brief 66: The profile on screen gets the writes

**Depends on:** none.

**Builder:** Opus: the order of the switch, the open pages and the pending writes matters, in three files.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A person can pick their own profile and still read and write another person's notes, reading places and LaTeX
projects. It happens on a shared tablet after a day of rest, and with two tabs.

The server keeps one active profile per signed-in browser. The web app keeps its own idea of it. They part in two
places.

- **The picker.** After 24 hours without use the app asks "Who's reading?" and marks the default profile meanwhile
  (`apps/web/src/lib/auth.ts:131-143`). Picking that default profile stops at `auth.ts:180-185`, because it is marked
  already, and the server is never told. If the last person was Bogdan, the rail says Ana, the Notes page lists
  Bogdan's notes, and a new note is saved to Bogdan.
- **Two tabs.** Nothing tells a tab that another one switched. With Ana's book open in one tab and a switch to Bogdan
  in the other, six page turns in Ana's tab moved Bogdan's place to page 7 and left Ana's on page 1. An open note of
  Ana's keeps saying "Not saved, retrying".

Both were seen in a browser on 2026-12-22.

## Decisions

All settled. None is open.

- **`switchProfile` always tells the server and waits for the answer,** also when the picked profile is the marked
  one. A refusal shows the message the picker has today.
- **Without network the marked profile can still be picked,** as today, so downloaded books stay readable. The server
  is told at the `online` event, and the lists are read again after that.
- **Every progress write names its profile.** `updateProgress` takes a `profileId` and the server checks it, but the
  reader, the player and `routes/read.tsx` don't send it. The id is the one the book was opened with.
- **A switch in one tab reaches the others** by the `storage` event on the stored profile id. The other tab takes the
  new profile, clears the query cache as `switchProfile` does, and doesn't call the server again.
- **A page that belongs to one person goes back to its list** in the tab that follows: an open note to Notes, an open
  LaTeX project to LaTeX. What wasn't saved is written to the stash first, under the old profile, so the "recovered"
  banner offers it later. A book stays open and takes the new person's place the next time it is opened.
- **No profile header on requests.** Decision D35 refused it, and this needs none.

## Files you OWN

- `apps/web/src/lib/auth.ts`, `apps/web/src/lib/use-progress-sync.ts`, `apps/web/src/player/use-media-progress.ts`,
  `apps/web/src/routes/read.tsx`, and their tests
- `apps/api/test/profile-scoping.test.ts`, one test
- `apps/web/src/notes/NoteEditor.tsx` and `apps/web/src/latex/LatexEditor.tsx`, only for the way back to the list

## Files you must NOT touch

- `apps/api/src/`

## What to do

1. Make the switch unconditional, then test it with a stored activity time 25 hours old and another profile active on
   the server.
2. Pass the profile id in the three progress calls. Test that the server refuses another account's id with 404: it
   does, and no test notices when that check is gone.
3. Add the `storage` listener beside the store and the two ways back.

## Acceptance

- With Bogdan active on the server and an old activity time, picking the default profile lists the default profile's
  notes, and a new note is saved to it.
- With a book open in one tab, a switch in another tab never moves the new person's place in that book.
- An unsaved note in the first tab is offered again when its owner opens it.
- Without network and with an old activity time, the marked profile can be picked and a downloaded book opens.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Added 2026-12-22 by brief 55

- **"What wasn't saved is written to the stash first" fails while a recovered banner is on the screen.** Both editors
  leave the stash alone until the person chooses, so the text typed since is kept nowhere
  (`apps/web/src/notes/NoteEditor.tsx`, `copying`, and `apps/web/src/latex/LatexEditor.tsx:137-141`). Brief 77 gives
  every open note a copy of its own. Build it first, or test the way back with a banner open.
