---
title: What the kept-list brief left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 96](../briefs/done/96-a-page-is-marked-as-sent-by-its-count.md), [brief
98](../briefs/done/98-both-rows-of-a-pair-follow-a-sent-page.md), [brief
99](../briefs/done/99-every-page-on-the-way-out-has-its-count.md), [brief
100](../briefs/done/100-a-browser-behind-the-server-counts-on-from-it.md), [brief
106](../briefs/done/106-a-start-that-stopped-between-two-steps-starts-again.md) and [brief
107](../briefs/done/107-an-older-server-starts-on-a-newer-database.md).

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
   replayed. Brief 94 is built: a place's record keeps `turn`, so the mark could go by the count. Done by
   brief 96 on 2026-12-25.
4. **`apps/api/test/note-pdf.test.ts:93` compares the sizes of two PDFs made at different moments.** It failed once
   in a full gate on 2026-12-24 by one byte and passed alone three times.
5. **A book with another format has two rows, and one answer corrects one of them.** The list shows the place of the
   converted copy on the source's row when that place is newer (`listLibraryForProfile`). The answer to a write has the
   book's own place only, and `takeIntoLists` puts it on that book's row. So after a page turn in one format, the
   other format's row in a kept list has the place from before until the next list comes, and a source's row can show
   its own older place where the list would show the copy's. Read from the code on 2026-12-24, not replayed. Home
   asks for the list again when it is drawn with a network, so it shows only without one. Done by brief 98 on
   2026-12-25.
6. **`reading-place.spec.ts:417` compares an opening with a silent server against a usual one plus 2.9 seconds.** It
   failed once on 2026-12-24 on a busy machine (5.0 s where 4.5 s was the limit) and passed six times of six alone.
   The time is the browser's own clock, so the machine's stepping clock isn't the cause; the load is.
7. **Browser data put back from an older copy has a count below the server's.** The id is the same and the count is
   the old one, so the server takes each page turn for an earlier one and keeps its own page, until the count passes
   its row's (`upsertProfileProgress`). The second of two tabs on one book has the same for one page: a page turned
   and left within the second goes with the count that its own tab held back. Not built: the answer says whether the
   page was taken, and a browser that was refused by its own older count lifts its count above the row's and sends
   again. Read from the code on 2026-12-24, not replayed. Done by brief 100 on 2026-12-26.
8. **A second page on the way out goes without a count.** The first page turned and left takes the count the
   browser held back, and a second one before the next counted write has none, so the server orders it by arrival
   (`pageTurnAhead` in `apps/web/src/lib/offline-store.ts`, `use-progress-sync.ts`). A slower counted write from
   before it can then replace it, which is the path brief 94 closed everywhere else. Found by the auditor of brief 94
   on 2026-12-24, read from the code, not replayed. Done by brief 99 on 2026-12-26: eight are held back.
9. **A start that stops between a migration's commit and its record can't start again.** Knex writes the row in
   `knex_migrations` after the migration's own transaction. Three migrations add columns with no check for a column
   that is already there (`20261027000000-jukebox-idle-report.ts`, `20261027000001-jukebox-failures.ts`,
   `20261224000000-progress-page-turn.ts`), so the next start fails on "duplicate column" and the server exits
   until someone repairs it by hand. No data is lost. The baseline checks with `hasColumn` first. Read from the code
   on 2026-12-24, never seen. Done by brief 106 on 2026-12-26, for these three and `20261008000000-jukebox.ts`.
10. **The API from before a migration doesn't start on a database that ran it.** `runMigrations` in
    `apps/api/src/db/bootstrap.ts` lets Knex compare the list, and Knex refuses with "The migration directory is
    corrupt, the following files are missing" when the database knows a migration the code doesn't. So the image
    from before a migration can't be put back. The queries of that image name their columns and would work, since a
    migration here only adds. Shown on 2026-12-24 with a throwaway database: the list without the newest migration
    was refused on a database that had it. Decided for the brief: `disableMigrationsListValidation`, because a
    migration that only adds leaves the older code working, and a server that doesn't start locks everyone out. Done
    by brief 107 on 2026-12-26.
11. **The Ward cutover still fails when it runs a second time.** `20260906000000-ward-cutover.ts` makes
    `profile_selections` without looking, so a new database whose first start is stopped right after it doesn't start
    again. A database that has it recorded is not concerned. Shown by the test of brief 106 on 2026-12-26, which leaves
    it out: the brief kept the file closed. One `hasTable` would do.
12. **The account script can meet a server that frees its lock.** Since brief 106's repair the server's start frees a
    migration lock that is on, as one an earlier process left. `seed:user` holds the same lock for a moment while it
    migrates, so a server that starts in that moment frees a live one and both migrate. With nothing to migrate that
    does no harm. During an upgrade or on a new database one of the two can stop with an error, and the server is
    started again. No row is lost. Read in the code on 2026-12-26 by the review of brief 106, never seen. The texts
    say such a lock is "always" a left-over: "nearly always" is right, and the script shouldn't run while a server
    starts for the first time or upgrades.
13. **The warning about a freed lock can be lost.** `server.ts` writes it after the database is open. When the start
    fails after the lock was freed, the process ends before the line, and the next start finds no lock to report.
    Only a log line is missing. Read in the code on 2026-12-26.
