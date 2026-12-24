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
   replayed. Brief 94's count would close it if the mark went by the count.
4. **`apps/api/test/note-pdf.test.ts:93` compares the sizes of two PDFs made at different moments.** It failed once
   in a full gate on 2026-12-24 by one byte and passed alone three times.
