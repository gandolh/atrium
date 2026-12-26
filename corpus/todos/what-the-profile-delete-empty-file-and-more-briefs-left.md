---
title: What the profile-delete, empty-file and "More" briefs left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 109](../briefs/done/109-an-empty-catalog-download-tries-the-next-source.md) and
[brief 110](../briefs/done/110-a-test-run-can-leave-the-catalog-alone.md).

Left by briefs 72 (a deleted profile keeps its LaTeX projects), 74 (every book has a name, an empty file is refused)
and 83 ("More" in Discover adds books). None of it blocks them.

1. **The delete button names one kind when two move.** With notes and LaTeX projects it reads "Move notes & delete",
   with projects alone "Move projects & delete" (`apps/web/src/profiles/ManageProfiles.tsx`, `deleteLabel`). Brief 72
   gave the sentence above it and no words for the button. "Move & delete" would be right in every case. The owner's
   wording. Closed on 2026-12-24 by [brief 89](../briefs/done/89-the-delete-button-says-move-and-delete.md).
2. **What the web app shows for an empty upload was not looked at.** The API answers 400 "This file is empty." and
   the test holds that. Whether the upload dialog shows that sentence or its own general one is open.
3. **A search opened a few minutes ago comes back with all its pages** while the query cache holds it
   (`apps/web/src/discover/use-catalog.ts`). Brief 83 says a new search starts with one page; a search that comes back
   is not a new one in the cache's eyes. Decide whether it should be.
4. **"More" still reads "Loading…" while the next page loads,** as before. Brief 83 didn't ask for a change.
5. **An empty download from the catalog is answered as a failed download** (`features/catalog/service.ts`). No brief
   covered the case. The person sees the general sentence for a download that failed. Done by brief 109 on 2026-12-26.
6. **Not run after brief 72:** the browser specs other than `discover.spec.ts`. None opens the delete dialog;
   `profile-switch.spec.ts` deletes a profile without notes or projects through the API when it cleans up.
7. **A scratch API with an empty data folder fetches the whole public catalog at start.** A builder who wipes that
   folder between runs fetches it again. Keep one data folder for a run, or give the API a switch that leaves the
   catalog alone in a test run. Done by brief 110 on 2026-12-26: `CATALOG_REFRESH=off`.
