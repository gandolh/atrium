---
name: verify-reading-place
description: Model-checks the place of a book that is read on two devices and kept in the browser for reading without a network, so that the place read last wins, a place that was never sent is not replaced by an earlier one, a record marked as sent holds what was sent, and Home with a network leaves no place unsent. Use before and after a change to flush, flushPendingProgress or sendPendingPlace in use-progress-sync.ts, the place functions of offline-store.ts, the list effect of useLibraryList, PATCH /library/:id/progress or upsertProfileProgress, and when check-models.mjs says verify-reading-place failed.
---

# Verify the reading place

A small TLA+ model of the code, checked by TLC in every order the steps can happen, and a replay of each broken path on
the real code.

The rules. The first three are worded as in the brief that asked for the model, the fourth is from 2026-12-26:

1. The place you read last wins, on the server and on every device that has been online since.
2. A place that was never sent is not replaced by one from the server that was read earlier.
3. A record that is marked as sent holds what was sent.
4. Home with a network sends every place that was never sent.

| Rule in `Reading.tla` | The harm when it breaks |
|---|---|
| `LastReadWins` (1): once the last place got as far as the server, the server has it, and a device whose record has held it still holds it | You are back on a page you read days ago, on every device |
| `UnsentIsKept` (2): the last place read on a device is in its record until it got as far as the server | The pages you read on the train are gone |
| `SentHoldsWhatWasSent` (3): a record marked as sent holds a place that reached the server | A page is never sent, because the record says it was |
| `HomeSendsWhatIsUnsent` (4): on Home with a network, with nothing on its way and no run of `flushPendingProgress` left, no place is unsent | The page stays on this device until something else makes Home send it, and your other device opens at the one before |

## What it found

The code of 2026-12-24 broke the first rule in three ways. Each path was replayed on the real code, and all three were
repaired the same day.

- **`LastReadWins`, repaired 2026-12-24: Home's kept list replaced a page that was sent** (`kept-list` still has that
  list and breaks the rule, `today-list` holds). You turned pages in a downloaded book, the place was sent and marked
  as sent. Back at Home, `useLibraryList` first drew the list react-query kept, with the place from before, and
  `refreshOfflineSnapshots` wrote that over the record. A new list corrected it, unless the network was gone by then:
  the book then opened at the old place.
  [Brief 93](../../../corpus/briefs/done/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md). Home now
  hands over only a list that came from the server while it is on the screen. That alone was half a fix
  (`fresh-lists`): a list that was asked for before a write was answered still arrived after it. So a list that is on
  its way when an answer is taken is dropped, before the record is marked. Since
  [brief 95](../../../corpus/briefs/done/95-a-page-that-is-sent-no-longer-fetches-the-whole-library.md) its first
  fetch is dropped too, the lists that are kept take the book's row from the answer, and no list is fetched
  (`takeIntoLists`). Only a list that was dropped while it is drawn is asked for again.
- **`LastReadWins`, repaired 2026-12-24: of two page turns the earlier one won** (`by-arrival` still has a server that
  keeps what arrives last and breaks the rule, `today-turns` holds). `flush` sent a page turn without a time and
  without waiting for the one before it. When the writes arrived the other way round the server had the earlier page,
  and the device held the later one as sent.
  [Brief 94](../../../corpus/briefs/done/94-the-page-turned-last-wins-when-its-write-arrives-first.md). Waiting for the
  write before it is half a fix (`waits`): the page that waited is read before the earlier write arrives, so when it
  goes later with its own time the server refuses it and answers with the earlier page. The fix that holds is a server
  that knows which page turn of which device it has. A browser makes an id once and counts its page turns
  (`countPageTurn` in `offline-store.ts`), every write of a page carries both, and `upsertProfileProgress` takes only a
  later page turn from the device its row is from, whatever the times say. The count is the model's number of the
  place: one for the whole device, never one that starts again in a record.
- **`LastReadWins`, repaired 2026-12-24: an answer was taken twice** (`answer-twice` still takes each and breaks the
  rule). A place that was still to be sent went twice, by an opening whose answer was slow and by Home. A page turned
  elsewhere had arrived before the second one. The second answer had the newer place and was taken first, then the
  first answer put the older one back. `markLocalProgressSynced` now takes the server's place only from the answer
  that finds the record still to be sent. The replay holds every list back, because a list that arrives after the late
  answer puts the newer place there again. Before the repair above it could not be made to fail at all: the list Home
  kept was written over the record first, with a new time, and the late answer was then for no page the record knew.
- **`HomeSendsWhatIsUnsent`, repaired 2026-12-26: a call that came while a run was under way was dropped**
  (`call-dropped` still drops it and breaks the rule, `today-calls` holds). Home was drawn without a network and sent
  the unsent page. The network came back before that try had failed, and `flushPendingProgress` had one run at a time:
  `online` was given the run that was under way, that run failed for the network from before, and nothing set off
  another. The place was kept as unsent and went at the next drawing of Home or opening of the book. The same happens
  without `online`, when Home is left while its try is on its way and drawn again after a page was turned.
  [Brief 119](../../../corpus/briefs/done/119-a-page-turned-behind-a-late-answer-is-sent-every-time.md). A call during
  a run now sets one more off after it (`oneAtATime`), however many calls there were.
- **`LastReadWins`, repaired 2026-12-28: a list that had come wrote its old place over a page that was just sent**
  (`list-handed-over` still writes the place the list came with and breaks the rule, `today-list` holds). A page was
  read on without a network. Back at Home with one, the list came with the place from before, and
  `refreshOfflineSnapshots` wrote the copies' details. The answer for the page was taken meanwhile, so the page counted
  as sent when the same function got to the places, and the old one went over it. When the network went before the next
  list came, the book opened there. The model took a list in one step until then, so it could not find this.
  [Brief 120](../../../corpus/briefs/done/120-a-list-handed-over-never-replaces-a-page-just-sent.md). The places go by
  the kept list now, as it is when their transaction is made: an answer puts its row there before it marks the page.
  That alone was half a fix (`list-kept-by-then`). The same page can go twice, and when its two answers are taken the
  other way round the kept row has the earlier place, which was then written over the later one. So a book is left out
  when its row isn't the one the list came with any more: the answer that brought the new row has seen to its place.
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

- Two devices and one book. Three places, the start included, in the four configs with a list that are named below and
  in `answer-twice`, and four in the others. One write fails: it never arrives, or its answer never does. The first
  device loses its network once.
- The list in two steps made its configs about four times as large, so each of them leaves something out:

  | Config | Places | A failing write | The network is lost | Slow network | States |
  |---|---|---|---|---|---|
  | `today-list` | 4 | no | yes | no | 963,056 |
  | `today-kept` | 3 | no | yes | no | 248,032 |
  | `fixed-list` | 3 | yes | no | no | 386,912 |
  | `fixed` | 3 | no | yes | yes | 337,120 |
  | `list-kept-by-then` | 3 | yes | no | no | 110,356, up to the broken rule |

  On 2026-12-28 two larger ones were run once by hand, and the three rules held: `today-list` with a failing write in
  5,761,904 states, and `fixed` with one in 1,695,200. With one worker on a busy laptop both pass the 120 s at which a
  run is cut off.
- `today-list` is the longest, with 103 s for itself on a busy laptop. `fixed-turns`, `today-turns` and
  `today-kept-turns` have 69,112 states and take 3 to 5 s, and every config that breaks a rule but `list-kept-by-then`
  stops within 2 s and 5,000 states.
- `today-kept` has the list, no slow network and no failing write. `today-kept-turns` has a slow network, the failing
  write and no list. The code from before the list was repaired, with all of it together, was run once by hand: with
  three places the second and third rule held in 1,542,336 states and 41 s, and with four it did not finish in 160 s. A
  run is cut off at 120 s, so that size has no config.
- `Calls`: in every config but `call-dropped` and `today-calls`, Home sends an unsent place at any time. That covers
  whatever sets it off, and is enough for the first three rules. The fourth needs what sets a run off, so those two have
  it: Home that is drawn, and `online` while it is. They have a slow network, no list, and no write that fails while
  the network works. After such a failure the place waits for the next call, which no rule forbids. A new list that
  differs from the kept one sets a run off too, and an opening sends the place by itself: both only send more, and are
  left out. `today-calls` has 100,300
  states in 4 s.
- Each `today` config looks at one part: `today-list` has the list and no slow network, and `today-turns` has a slow
  network and no list. Since the server knows the device, `today-turns` is `fixed-turns` under another name, and
  `today-list` is `fixed-list` in another size.
- A list that comes at Home is taken in two steps, as `refreshOfflineSnapshots` has two transactions: it is kept and
  handed over, and its places are written later (`WritePlaces`). Anything can happen in between, but for one thing: a
  second list waits until the places of the first are written. In the code its own places are written after them too.
- At every answer the model drops a list on its way and the list that is kept takes the answer's place, as the code
  does. With another row there, nothing is left to write from a list that is being handed over. With one book the model
  can't show the harm of a kept list that is handed over once a row was put into it: the old row of another book. A
  replay holds that.
- An answer that is taken after a later one of the same book puts its earlier place into the kept list. The record is
  not changed by it, and the next list corrects the row.
- The model says that a device does not lose the last place once its record held it. It does not say when a device hears
  of a page turned elsewhere.
- `OthersWait`: while a write of one device is on its way, or its answer is, nobody turns a page on the other one.
  `slow-elsewhere` shows what happens without it.
- When a device loses its network, what had left it has arrived by then or never does.
- A place is a number. Which line or page it stands for, and what an EPUB does while it is laid out, are the reader's.
- The model has one list. The first fetch of a second one, Home's in an order it hasn't shown yet, is dropped by the
  code too (`cancelQueries`), and a replay holds it: `invalidateQueries` alone left it on its way.
- A device in the model has one tab, and its count is the number of the place. The write on the way out of the reader
  can't wait until its page is counted: it goes with one of the eight counts that an earlier transaction held back and
  wrote down as used, or with none after the eighth (`pageTurnAhead`). A count that the browser kept behind the one it
  sent is not in the model. That needs a count apart from the place on every write and on the server's row, and a step
  that loses the keep: three actions change, not one variable. Three replays hold it (`progress.replay.spec.ts`, a page
  written on the way out). A second tab that turned pages of the same book is not in the model either.
- A browser whose data was put back from an older copy is not in the model: its count is behind the server's, and it
  sends a page once more (`countOnFrom`). `reading-place.spec.ts` replays it.
- Left out: documents and their versions, a page kept beside its place because the copy is another version, the pair of a
  converted book, a second profile, saving a book for offline reading (`putServerPlace`), a second list in another
  order, the pages that are nobody's place here (`sendTheRest`, which has one run at a time in the same way), and a
  clock that is set back. Until 2026-12-25 `markLocalProgressSynced` compared times of the device's own clock, so when
  that clock went back between two page turns, the answer for the first marked the second as sent. It goes by the count
  now, as the model always did, and `reading-place.spec.ts` replays it.
