---
title: A list that is being handed over replaces a page that was just sent
created: 2026-12-25
status: promoted
tags: [reader, reading-place, offline]
---

# A list that is being handed over replaces a page that was just sent

Promoted on 2026-12-27 to [brief 120](../briefs/done/120-a-list-handed-over-never-replaces-a-page-just-sent.md).

Seen by the builder of [brief 96](../briefs/done/96-a-page-is-marked-as-sent-by-its-count.md) on 2026-12-25, on the code
from before that brief as well as after it. Nothing here was changed.

**What a person sees.** A page is read on without a network. Back at Home with one, the page is sent and the server has
it, but the browser can keep the page from before as sent. If the network goes before Home has another list, the book
opens at the older page.

**Why.** `refreshOfflineSnapshots` (`apps/web/src/lib/offline-store.ts`) takes a list from the server in two
transactions: the copies' details first, then the places. The place of a page that is still to be sent is left alone, and
that is asked in the second one. When the answer for the page is taken between the two, the page counts as sent by then,
and the list from before writes its older place over it. `takeIntoLists` drops a list that is on its way, but this one has
come already.

**How it was shown.** `apps/web/e2e/progress.replay.spec.ts`, "leaves the first page turn of a later visit to be taken":
5 of 8 runs failed on the code from before brief 96 and 3 of 5 with it, each with page 3 as sent where 4 was expected. With
every write to the places store logged in the page, a run that fails has this order, and one that passes lacks the last
line:

1. A list comes to Home, asked for before the write of page 4 was answered. The first transaction starts (4215 ms).
2. The answer for page 4 is taken: the record says page 4, sent (4292 ms).
3. The second transaction finds nothing that waits, and writes page 3 as sent (4293 ms).

**For the brief.** The places that waited when the list was handed over have to stay out of it, also when they are sent
meanwhile: one transaction over both stores, or the list of what waited read first. The case above then has to pass ten
times of ten. The model `verify-reading-place` takes a list in one step (`TakeList`), so it can't find this: the step has
to become two.
