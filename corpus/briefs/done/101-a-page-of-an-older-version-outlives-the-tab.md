# Brief 101: A page read in an older version of a document is kept when the tab closes

**Depends on:** 100 (same files).

**Builder:** Opus: it keeps a page that is lost today, beside places that must not change.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A page is normally kept in the browser until the server has it. One case isn't: you read a downloaded document without
a network, and the download was replaced by another version meanwhile. That page is only in memory, and closing the
tab loses it.

`putLocalProgress` refuses such a page (`apps/web/src/lib/offline-store.ts:516-519`), because the place under the
book's key belongs to the new copy. It then stays in the map `inMemory`
(`apps/web/src/lib/use-progress-sync.ts:66-68`), whose comment says that closing the tab loses it. Read in the code,
not run.

## Decisions

All settled. None is open.

- **The page gets a record of its own in the same store:** the book's key with the version behind it, and the same
  `id` and `turn`. `putServerPlace`, `placeIn` and `listOfflineBooks` look up a book by its own key, so none of them
  sees it, and the copy's place isn't touched.
- **No upgrade of the browser database,** because the store takes any key and an older tab could hold an upgrade up.
- **`listPendingProgress` returns it with its key.** Once it is answered, or the server says the book or version is
  gone, or the version isn't read any more, that record is deleted. It is never marked and never becomes the book's
  place.
- **Only a page with a version is kept this way.** One without stays in memory, as today.
- **Removing the download removes it too,** through the same index on `id` (`:344-346`).
- **Stored data stays as it is:** only new records, and only these are deleted.

## Files you OWN

- `apps/web/src/lib/offline-store.ts`, `apps/web/src/lib/use-progress-sync.ts`
- `apps/web/e2e/downloaded-document.spec.ts`
- `corpus/wiki/pwa.md`, "Which place wins", and the sync of `.claude/skills/verify-reading-place/model.json`

## Files you must NOT touch

- `apps/api`, `DB_VERSION`

## What to do

1. Force it in a spec: download a document, open it without a network, replace the copy from a second tab, turn a page
   in the first, close it, open Home with the network back. The server must have the page in its version. See it fail.
   If you can't, stop, write why, and repair nothing.
2. Add a spec that the new copy still opens at its own place without a network.
3. Make the change. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- Both specs pass, and the first was seen to fail.
- After the page is sent, the browser's store has the same records as before the page was turned, but for the
  browser's own count.
- `apps/web/e2e/document-place.spec.ts` passes unchanged.
- The model run holds, and `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 101)". Web only, nothing new on the screen, no change of the browser
database's version. The owner deploys it with brief 100.

- **The fault is real.** Two versions are published and the older is downloaded. The newer is open without a network
  when a second tab swaps the copy, page 5 is turned, the tab is closed, and Home opens with the network back: the
  server had page 2 of the older version. It has page 5 of the newer now.
- **The page has a record of its own beside the copy's place** (`asideKeyOf` in `offline-store.ts`): the place's key with
  the version behind it, and the same `id` and `turn`. `putLocalProgress` says that key, `listPendingProgress` gives it
  as `asideKey`, and `deleteAside` ends the record once the page was answered, the book is gone or the version isn't
  read any more. A page that was turned meanwhile has another count and stays.
- **It is sent when Home opens and when the network is back,** also while the reader is open (`sendTheRest`), with the
  rule of brief 100 when another tab was ahead (`countOnFrom` reads this record then).
- **One case goes past the Decisions.** The copy can be read on after the tab was closed, and then both wait. Sending
  the page beside the copy first makes its version the one that is read, and the later page of the copy would never be
  sent. So the copy's place goes first. When its version isn't read any more it isn't sent, and the other page goes.
- **Another one was found by a case and is repaired:** the server caps a time that lies ahead of its own clock. On a
  phone whose clock is ahead, the page beside the copy then looked later than a page of the copy that was read after
  it, was counted on by the rule of brief 100, and won. `countOnFrom` now compares it with the place this browser keeps,
  whose time is from the same clock.
- **A page without a version stays in memory,** as before, and closing the tab loses it.
- **Twelve browser cases are new, and the two that forget a page also look at the store now.** Six of the new ones were
  seen to fail for this fault before the change. The other six hold what must not change: a later page of the copy (on
  Home and in the reader), the record that goes with the download, no record without a version, and none for a page
  that is turned once its version isn't read or the document is gone.
- **The whole store was compared, record by record:** before the page was turned, with the page (one more record, all
  others the same), and after it was sent (the same as before, but for the browser's own count).
- **Each of thirteen rules was broken once in a scratch copy, and a case caught it:** the page put in the copy's place, a
  record without a version, a record deleted whatever its count, a count taken on from the copy's place, a record that
  the download's removal doesn't find, a record that stays after the answer, the copy's place marked by an answer for
  the other page, the copy's place not sent first, the clock
  of the place not looked at, the page that waits for a place that can't be sent, and a record that
  stays when the version isn't read, when the book is gone, or when the reader itself hears either.
- **What stays:** when the phone's clock is set back between a page beside the copy and a later page of the copy, the
  first one looks later, and can win. An open tab with the web app from before sends the record too, but doesn't delete it;
  the next Home of this one does. Both read in the code.
- **The model** has no versions, so no step of it changed: all fifteen configs gave the recorded result in a `run`, then
  `sync`. Its `SKILL.md` says where such a page is kept now.
- **The rules stand on [document-versions.md](../../wiki/document-versions.md)** now. That section was split off `pwa.md`,
  which had grown past the 200 lines that the corpus lint allows.
- **Checks:** `reading-place.spec.ts` (54), `downloaded-document.spec.ts` (37), `document-place.spec.ts` (47, unchanged) and
  `progress.replay.spec.ts` (15, unchanged) pass whole on the code of this commit, the first three in two halves side
  by side with one worker each. In a run beside the full check "a page read after the phone's clock was set back is
  still sent" failed once, because the server didn't answer a read within five seconds. Alone it passed five times of
  five. The full `npm run check` exits 0.
- **Not run:** a phone, and the image build.
