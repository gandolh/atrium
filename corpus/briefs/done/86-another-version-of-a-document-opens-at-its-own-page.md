# Brief 86: Another version of a document opens at its own page

**Depends on:** 84, which changes `use-library.ts` too. Brief 87 comes after this one, and brief 81, the model, after
both.

**Builder:** Opus: four small repairs where the order of the steps decides.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from a review of the reading place after `95b5b53`. All four came from reading the code, and none was
reproduced. Line numbers are from that day. Paths are under `apps/web/src/` unless they say more.

## Context

1. **A shorter version cuts the page of a longer one.** `reader/pdf/PdfReader.tsx:64` keeps the number of pages, and
   only `onLoadSuccess` (109-112) sets it. When another file opens, the effect in 83-86 sets its page while the number
   is still the old file's, and the one in 88-90 cuts the page to that number. Version 2 is at page 30. You look at
   version 1, which has 25 pages, and go back: the version menu asks for page 30 (`reader/chrome/VersionPicker.tsx:46-48`)
   and page 25 opens. Then 25 is saved.
2. **A place outlives the version it was in.** Deleting a version (`apps/api/src/features/latex/routes.ts:698`) empties
   the place's version and keeps its page. With one version left, `pageInVersion` (`lib/document-version.ts:23-29`) takes
   it for a page of that one. `corpus/wiki/pwa.md` lists this under "Known edges".
3. **A page can count as sent before it is.** `putLocalProgress` keeps the old `syncedAt` (`lib/offline-store.ts:458`),
   and a page waits to be sent when `updatedAt` is later than that (422, 509). After a phone's clock was set back, the
   next pages are older than the last one that was sent, and they never go out.
4. **A download can stay at "downloading".** The file is stored, and then the place is asked for with no limit
   (`lib/use-library.ts:281`). A server that is silent just then keeps the card busy.

## Decisions

All settled. None is open.

- **The number of pages belongs to its file.** The state is the file and its count, and for any other file the count is
  unknown. Nothing is cut until it is known, and `goToPage` already does nothing until then. An effect that empties the
  number would run beside the one that cuts, so it repairs nothing.
- **The server ends the places in a version before it deletes the version,** with `resetProgressOnVersion(id,
  version.id)`, as publishing does (`routes.ts:652`). Afterwards nobody knows which places those were.
- **A page that was just read is always still to be sent:** its `syncedAt` is at most `updatedAt - 1`.
- **A download waits two seconds for the place,** then it is done. The answer is kept when it comes later. Brief 87 makes
  sure that it doesn't replace a page read since.

## Files you OWN

- `reader/pdf/PdfReader.tsx`, `lib/offline-store.ts` (`putLocalProgress`), `lib/use-library.ts` (the download)
- `apps/api/src/features/latex/routes.ts` (the delete), `apps/api/test/publish-positions.test.ts`
- `apps/web/e2e/devices.ts`, `document-place.spec.ts`, `downloaded-document.spec.ts`
- `corpus/wiki/pwa.md`: the known edge goes

## Files you must NOT touch

- `document-version.ts`, `use-hydrate-book.ts`, `use-progress-sync.ts`: brief 87 has the last two
- The database's tables

## What to do

1. One failing test for each point. A point that can't be made to fail is dropped, and the outcome note says so.
   - Point 1: `publishAgain` in `devices.ts` writes six pages each time (142). Give it a number of pages, and publish
     one version of six and one of twelve.
   - Point 2: in the API, "deleting a version ends the places in it, and leaves the others". In the browser: publish two,
     read page 5 of the newest elsewhere, delete it, and open the document by its address.
   - Point 3: the phone's clock in the tests never goes back (`setPhoneClock`, 73-82), so the test needs one that does.
   - Point 4: the network turns silent right after the file is stored.
2. The repairs, in that order.

## Acceptance

- A version of twelve pages, left at page 10 for one of six pages, is at page 10 again. The server has page 10.
- After the newest version is deleted, a reader who was in it opens the other at its start. A reader who was in the
  other stays at their page.
- After the clock goes back an hour, a page turn without a network reaches the server when the network is back.
- With a server that is silent after the file, the card says that the book is downloaded within three seconds.
- `reading-place.spec.ts`, `document-place.spec.ts` and `profile-switch.spec.ts` pass with today's cases unchanged.
- `npm run check` exits 0. Deploy step: the API, then the web app, the owner's.

## Outcome (2026-12-23)

Built in the commit whose subject ends in "(brief 86)". All four could be made to fail first. Needs the API deploy, then
the web deploy, the owner's.

- **A longer version opens at its own page after a shorter one.** The number of pages is kept with its file, and counts
  for no other. Before, a version of twelve pages came back at page 6 after one of six, and 6 was saved. A version whose
  file can't be read changed the place too, and doesn't any more. The height of a page is kept with its document for the
  same reason: in scroll view the reader goes to its page once more when the new document has said it, as at a first
  opening. Without that it stayed at the top, which `document-place.spec.ts` noticed.
- **Deleting a version ends the places in it.** Tested on the real route with two readers in the deleted version and one
  in another. In the browser the version that is left opens at its start, where it opened at page 5 of the deleted one.
- **A page read after the phone's clock was set back is sent.** Its `syncedAt` is at most one less than its own time.
- **A download is done two seconds after its file is here,** also when the server doesn't say where the book was read. An
  answer that comes later is kept.
- Tests: `publish-positions.test.ts` in the API, four in `document-place.spec.ts` and two in
  `downloaded-document.spec.ts`. The last one runs on a clock of its own, so nothing in it waits two seconds.
- **Left for brief 87:** the answer that comes later also replaces a page that was read and sent since (its point 3). The
  wait makes that easier to meet than before, because the book can be opened while the answer is still on its way.
- **Left open:** a page that is on its way to the server when the clock is set back marks the next page as sent too, when
  its answer comes (`markLocalProgressSynced` takes the later of the two times). It needs the clock to go back between two
  page turns, and it is lost only if sending the second one fails.
- **Found and not changed, for brief 81:** the place that a download keeps can go again. When Home's list is from before
  the book was read elsewhere, `refreshOfflineSnapshots` writes that list's older place over it on the way from Home to
  the reader, and without a network the book opens there. Seen with an answer in time and with a late one. After a reload
  it opens where it should.
