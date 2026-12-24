---
title: What the kept-list brief left
created: 2026-12-24
status: open
---

Left by brief 93 (the list Home kept does not replace a page that was sent). The rules are on
[the PWA page](../wiki/pwa.md), "Which place wins".

1. **One break has no spec.** With the list asked for again after the place is marked as sent, not before, every spec
   still passes: the list would have to land inside the marking transaction. Brief 95 changed the step (the list is
   dropped and the kept lists take the answer's row) and looked again on 2026-12-24: the order still has no spec, for
   the same reason. A spec would have to keep the browser database's transaction open by hand.
2. **The specs of brief 93 wait on a count of write transactions** on the places store, not on time. A change that
   stops opening a transaction when an answer is taken makes them run into their time limit, with no word on why.
3. **`markLocalProgressSynced` takes the later of two device times** (`apps/web/src/lib/offline-store.ts`). If the
   clock goes back between two page turns, the first answer can mark the second as sent. Read by brief 81, not
   replayed. Brief 94 is built: a place's record keeps `turn`, so the mark could go by the count. It doesn't yet.
4. **`apps/api/test/note-pdf.test.ts:93` compares the sizes of two PDFs made at different moments.** It failed once
   in a full gate on 2026-12-24 by one byte and passed alone three times.
5. **A book with another format has two rows, and one answer corrects one of them.** The list shows the place of the
   converted copy on the source's row when that place is newer (`listLibraryForProfile`). The answer to a write has the
   book's own place only, and `takeIntoLists` puts it on that book's row. So after a page turn in one format, the
   other format's row in a kept list has the place from before until the next list comes, and a source's row can show
   its own older place where the list would show the copy's. Read from the code on 2026-12-24, not replayed. Home
   asks for the list again when it is drawn with a network, so it shows only without one.
6. **`reading-place.spec.ts:417` compares an opening with a silent server against a usual one plus 2.9 seconds.** It
   failed once on 2026-12-24 on a busy machine (5.0 s where 4.5 s was the limit) and passed six times of six alone.
   The time is the browser's own clock, so the machine's stepping clock isn't the cause; the load is.
7. **Browser data put back from an older copy has a count below the server's.** The id is the same and the count is
   the old one, so the server takes each page turn for an earlier one and keeps its own page, until the count passes
   its row's (`upsertProfileProgress`). The second of two tabs on one book has the same for one page: a page turned
   and left within the second goes with the count that its own tab held back. Not built: the answer says whether the
   page was taken, and a browser that was refused by its own older count lifts its count above the row's and sends
   again. Read from the code on 2026-12-24, not replayed.
