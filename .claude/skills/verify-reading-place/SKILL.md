---
name: verify-reading-place
description: Model-checks the place of a book that is read on two devices and kept in the browser for reading without a network, so that the place read last wins, a place that was never sent is not replaced by an earlier one, and a record marked as sent holds what was sent. Use before and after a change to flush or sendPendingPlace in use-progress-sync.ts, the place functions of offline-store.ts, the list effect of useLibraryList, PATCH /library/:id/progress or upsertProfileProgress, and when check-models.mjs says verify-reading-place failed.
---

# Verify the reading place

A small TLA+ model of the code, checked by TLC in every order the steps can happen, and a replay of each broken path on
the real code.

The three rules, as the brief that asked for the model words them:

1. The place you read last wins, on the server and on every device that has been online since.
2. A place that was never sent is not replaced by one from the server that was read earlier.
3. A record that is marked as sent holds what was sent.

| Rule in `Reading.tla` | The harm when it breaks |
|---|---|
| `LastReadWins` (1): once the last place got as far as the server, the server has it, and a device whose record has held it still holds it | You are back on a page you read days ago, on every device |
| `UnsentIsKept` (2): the last place read on a device is in its record until it got as far as the server | The pages you read on the train are gone |
| `SentHoldsWhatWasSent` (3): a record marked as sent holds a place that reached the server | A page is never sent, because the record says it was |

## What it found

The code of 2026-12-24 breaks the first rule in two ways. Each path was replayed on the real code and has a brief.
Nothing is repaired yet.

- **`LastReadWins`, open: Home's kept list replaces a page that was sent** (`today-list`). You turn pages in a
  downloaded book, the place is sent and marked as sent. Back at Home, `useLibraryList` first draws the list react-query
  kept, with the place from before, and `refreshOfflineSnapshots` writes that over the record. A new list corrects it,
  unless the network is gone by then: the book then opens at the old place.
  [Brief 93](../../../corpus/briefs/todo/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md). Handing over
  only a list that has just come is half a fix (`fresh-lists`): one that was asked for before the write was answered
  still arrives after it.
- **`LastReadWins`, open: of two page turns the earlier one wins** (`today-turns`). `flush` sends a page turn without
  a time and without waiting for the one before it, and the server keeps what arrives last. When the writes arrive the
  other way round the server has the earlier page, and the device holds the later one as sent.
  [Brief 94](../../../corpus/briefs/todo/94-the-page-turned-last-wins-when-its-write-arrives-first.md). Waiting for the
  write before it is half a fix (`waits`): the page that waited is read before the earlier write arrives, so when it
  goes later with its own time the server refuses it and answers with the earlier page. The fix that holds is a server
  that knows which page turn of which device it has.
- **`LastReadWins`, a suspicion with no replay: an answer is taken twice** (`answer-twice`). A place that is still to be
  sent goes twice, by Home and by an opening. A page turned elsewhere arrives between the two. The second answer has the
  newer place and is taken first, then the first answer puts the older one back. Brief 93 has it as a point that is
  dropped if it can't be made to fail.
- **`UnsentIsKept` and `SentHoldsWhatWasSent` hold today** (`today-kept`, `today-kept-turns`). Two guards keep them: the
  list leaves a place that is still to be sent (`list-over-unsent` breaks the second rule without it), and an answer
  marks the record only if it still holds that page turn (`marks-whatever` breaks the third).
- **A limit that is known, not a finding** (`slow-elsewhere`): a write without a time counts as read when it arrives. A
  page turned on the other device while it is on its way loses to it. Only the server compares times, because a phone's
  clock can be wrong, and this is the price.

`Reading.fixed.cfg`, `Reading.fixed-list.cfg` and `Reading.fixed-turns.cfg` hold with the three fixes together.

## Run it

```sh
node vendor/house-style/bin/check-models.mjs run verify-reading-place
cd apps/api && node --import tsx --import ./test/setup.ts --test test/progress.replay.test.ts
cd apps/web && npx playwright test --workers=1 e2e/progress.replay.spec.ts
```

The first needs Java 11 or later and takes about half a minute. The third needs the app running on a scratch database
and the variables that `apps/web/e2e/fixtures.ts` and `playwright.config.ts` read; `npm run check` doesn't run it.

A rule that the code breaks today is marked in its replay: `expectFailure` on the server, and `test.fail()` right before
the rule in the browser. Either one turns red once the bug is gone.

## When you change the code

1. Change the model in the same way. The comment over each action names its function. One action is the code between two
   `await`s, one SQL statement, or one request on its way.
2. Run the commands. Read a broken rule's path with `/statechart`, then find each of its steps in the code. If a step
   can't happen there, the model is wrong; if every step can, it is a bug, and a replay shows it.
3. `node vendor/house-style/bin/check-models.mjs sync verify-reading-place` records the files' contents, once every run
   gives its recorded result. Run it only after steps 1 and 2.

A change that touches a covered file and none of the steps needs only step 3, after you have looked.

## When a finding is fixed

1. Remove `expectFailure` or `test.fail()` from its replay.
2. Set the fixed value in every `today` config, because each of them describes the code as it is. In `model.json` the
   config of the fixed rule becomes `holds`.
3. Move "(the code today)" in the model's comment to the new value.
4. Keep one config with the old value that still breaks the rule: copy the `today` config first, under a name such as
   `Reading.kept-list.cfg`.
5. Move the finding's line above to the past tense, repoint its link to `done/`, and `sync`.

## What it covers, and what it doesn't

- Two devices and one book. Three places, the start included, in `fixed` (the list and a slow network together),
  `today-kept` and `answer-twice`, and four in the others. One write fails: it never arrives, or its answer never does.
  The first device loses its network once.
- Every config ends in seconds, one after the other on a laptop: `fixed-list` 407,192 states in 19 s, `today-kept`
  240,638 in 10 s, `fixed` 149,060 in 7 s, `today-kept-turns` 80,908 in 6 s, `fixed-turns` 69,112 in 4 s, and each config
  that breaks a rule stops within 2 s and 5,000 states.
- `today-kept` has the list, no slow network and no failing write. `today-kept-turns` has a slow network, the failing
  write and no list. Today's code with all of it together was run once by hand: with three places the second and third
  rule held in 1,542,336 states and 41 s, and with four it did not finish in 160 s. A run is cut off at 120 s, so that
  size has no config.
- Each `today` config that breaks the first rule looks at one path: `today-list` has no slow network, `today-turns` no
  list.
- The model says that a device does not lose the last place once its record held it. It does not say when a device hears
  of a page turned elsewhere.
- `OthersWait`: while a write of one device is on its way, or its answer is, nobody turns a page on the other one.
  `slow-elsewhere` shows what happens without it.
- When a device loses its network, what had left it has arrived by then or never does.
- A place is a number. Which line or page it stands for, and what an EPUB does while it is laid out, are the reader's.
- Left out: documents and their versions, a page kept in memory because the copy is another version, the pair of a
  converted book, a second profile, saving a book for offline reading (`putServerPlace`), a second list in another
  order, and a clock that is set back. `markLocalProgressSynced` compares times of the device's own clock: when that
  clock goes back between two page turns, the answer for the first can mark the second as sent. Nobody has replayed that.
