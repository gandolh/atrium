# Brief 87: The page you turned last wins

**Depends on:** 84 and 86, which change `use-library.ts`, `read.tsx` and `offline-store.ts` too. Brief 81, the model,
comes after this one and describes the code as this leaves it.

**Builder:** Opus: races between a page turn, an answer that is late and a change of the reader.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from a review of the reading place after `95b5b53`. All five came from reading the code, and none was
reproduced. Line numbers are from that day. Paths are under `apps/web/src/`.

## Context

1. **Opening one of a pair writes an old place back.** `routes/read.tsx:103-106` asks for the book's place and sends it
   back as read now, so that this one of the two opens next time. A page turned on another device between the two
   requests is replaced.
2. **A phone whose clock is behind loses a page turn.** After an opening without the server's word, a page turn asks for
   the versions first and is then always sent with the phone's own time (`lib/use-progress-sync.ts:93-103`). When that
   time is before the server's last one, the server keeps the older page and sends it back.
3. **An answer that is late replaces a page read since.** `putServerPlace` (`lib/offline-store.ts:468-476`) keeps a page
   that waits to be sent. A page that was read after the question and is sent already gives way to the older answer. A
   document's new file does the same (`lib/use-hydrate-book.ts:135-141`, `replaceOfflineFile` in
   `offline-store.ts:210-228`).
4. **A book can open with another reader's name.** `setLoadedBook` guesses whose place it is
   (`store/reader-store.ts:160`): the same book keeps the reader it had, another one gets whoever reads now. When the
   profile changes while a book opens, or before the same book is opened again, that can be the wrong one.
5. **A page can be nowhere.** When the downloaded copy has become another version, a page of the old one isn't kept here
   (`offline-store.ts:442-445`). If sending it fails too, it is gone.

## Decisions

All settled. None is open.

- **Point 1: the time is taken before the place is asked for, and goes along as `readAt`.** The server then keeps a
  later page (`apps/api/src/db/profiles-store.ts:132`). With a phone whose clock is behind, the other one of the pair may
  open next time. That costs one tap, and today it costs a page.
- **Point 2: `readAt` is sent only when the answer about the versions took more than 3 seconds,** measured with
  `performance.now()`. It is there for an answer that takes long. Three seconds is the silence that counts as long
  elsewhere (`FILE_SILENCE_MS`).
- **Point 3: the place here is replaced only if it is the one that was here when the server was asked.** Its `updatedAt`
  is remembered at the question and compared inside the same transaction that writes. A page that was only sent since
  keeps its `updatedAt`, so it doesn't count as changed.
- **Point 4: `setLoadedBook` is told whose place it is.** The reader stands right after the book's id and can't be left
  out. `useHydrateBook` passes the one it asked for, and the version menu the one that is loaded.
- **Point 5: a page that was neither kept nor sent stays in memory,** one for each book and reader. It goes out when Home
  opens and when the network is back, also while the reader is open. A 404, or an answer that the version isn't read any
  more, drops it. Closing the tab loses it: the copy here is another version by then, and its place is that one's.

## Files you OWN

- `lib/offline-store.ts`, `lib/use-hydrate-book.ts`, `lib/use-progress-sync.ts`, `lib/use-library.ts`
  (`keepPlaceForCopy`)
- `routes/read.tsx` (the effect in 97-111), `store/reader-store.ts`, `reader/chrome/VersionPicker.tsx` (line 48)
- `apps/web/e2e/reading-place.spec.ts`, `document-place.spec.ts`, `downloaded-document.spec.ts`,
  `profile-switch.spec.ts`, `devices.ts`
- `corpus/wiki/pwa.md`: "Which place wins" and "Which version of a document opens"

## Files you must NOT touch

- `apps/api/`: it has all that this needs
- `refreshOfflineSnapshots`: brief 81 looks at it

## What to do

1. One failing test for each point. A point that can't be made to fail is dropped, and the outcome note says so.
2. The repairs, one point at a time, each with the whole of the four specs after it.
3. `putLocalProgress` answers whether it kept the page. Point 5 needs that.

## Acceptance

- A page turned elsewhere while one of a pair opens is still the server's place afterwards.
- With a phone ten minutes behind, a page turned after an opening without the server's word stays, here and there.
- With the answer about the place held back, a page that is turned and sent meanwhile is still the place here after the
  answer comes. The same when a document's new file comes.
- With the profile changed while a book opens, each reader has their own page. The same book opened by the second reader
  is at the second reader's place, and a page turn is saved for them.
- With the copy replaced and the server away, a turned page reaches the server when the network is back.
- Today's cases in the four specs pass unchanged.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 87)". All five could be made to fail first, so none was dropped. Needs
the web deploy, the owner's.

- **Opening one of a pair leaves a page turned elsewhere since.** The time taken before the question goes along as
  `readAt`. The write in `read.tsx` was half of it: the reader sends the place it opened at 1.2 seconds after every
  opening, as read now, and replaced the same page. For one of a pair it has the time of the question too, until the first
  page turn. A version that is picked still counts as read now.
- **A page turned with the phone's clock behind stays.** After an opening without the server's word `readAt` goes along
  only when the answer about the versions took more than three seconds.
- **A late answer leaves a page read since.** Both places compare inside the transaction that writes, a download
  (`putServerPlace`) and a document's new file (`replaceOfflineFile`). A page read since in another version than the new
  file's doesn't count there: the copy is that file by then, and without a network it would open at its start.
- **A book opens with the reader it was asked for.** Of the two cases only the one where the same book is opened again
  failed on the code before. A test holds the other one.
- **A page that was neither kept nor sent is in memory** until it is sent, or doesn't count any more.
- **One case of today changed, in one step:** "gives way to a page that was read while the phone was still asking about
  the versions" in `reading-place.spec.ts`. It held the answer back for about a second and expected the page's own time to
  go along. That isn't long under the three seconds of point 2. The test now moves the clock that measures the wait on by
  four seconds before it lets the answer go, and expects what it did. Every other case passes unchanged.
- Tests: 16 new cases in the four specs. Each new rule was broken once, and a test failed for each.
- **The row "a copy, one version, and the server has the newest version" in `document-place.spec.ts` can fail when the
  machine's clock is set back** while it runs, on the code before this too. It compares a page read on the phone with one
  that the server stamped a few seconds earlier, and sets no phone clock. `setPhoneClock` would end that.
- **On a very busy machine a case about a downloaded document can fail for want of time.** An opening waits two seconds for
  the server, then shows the copy. That happened once in "forgets its page when the document is gone", in a tab that took
  14 seconds to load. It passed when the spec ran again.
- **Left open:** for a book that isn't one of a pair, the write 1.2 seconds after the opening still replaces a page turned
  on another device in that time.
