# Brief 106: A server stopped in the middle of an upgrade starts again by itself

**Depends on:** none.

**Builder:** Sonnet: four small checks and one test.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A database upgrade runs first and is written down as done afterwards. If the server is stopped between the two, the
next start runs the upgrade again, fails, and the server stays down until someone repairs it by hand. No data is lost.
This makes the second run do nothing.

Knex writes the row into `knex_migrations` after the migration's own transaction. Three migrations add columns without
looking first (`apps/api/src/db/migrations/20261027000000-jukebox-idle-report.ts:21-27`,
`apps/api/src/db/migrations/20261027000001-jukebox-failures.ts`,
`apps/api/src/db/migrations/20261224000000-progress-page-turn.ts`) and would fail on a column that is there.
`apps/api/src/db/migrations/20261008000000-jukebox.ts:28-69` makes four tables the same way. The baseline looks first
(`apps/api/src/db/migrations/20260830000000-baseline.ts:314-320`). Read in the code, never seen.

## Decisions

All settled. None is open.

- **Each added column is checked with `hasColumn` first, each on its own,** as the baseline does, inside the same
  transaction.
- **The four jukebox tables are checked with `hasTable`.** The todo names three migrations; this one has the same gap,
  on the first start of a new database.
- **The names and the order of the migrations don't change.** A database that has them all runs nothing.
- **Stored data stays as it is:** no row is read or changed.
- **The rule on `corpus/wiki/api-layering.md:108-113` changes with it.** It says a migration after the baseline must
  not be safe to run twice. From now on: one that adds a table or a column looks first, and why.

## Files you OWN

- The four migration files, `apps/api/test/migrations.test.ts`, `corpus/wiki/api-layering.md`

## Files you must NOT touch

- `apps/api/src/db/migrations/index.ts`, `apps/api/src/db/bootstrap.ts`, and the other migrations

## What to do

1. Write the test: for each migration that adds a table or a column, run the list up to and including it on an empty
   database, delete its row from `knex_migrations`, and run the whole list. See it fail for these four.
2. Add the checks and see it pass.
3. Change the rule on the page.

## Acceptance

- The test failed for four migrations before the change and passes for all after it.
- The schema of a new database, printed by the `sqlite3` program, is the same before and after the change.
- On a throwaway database with invented rows, deleting the newest migration's row and starting the server leaves every
  row as it was, and the server starts.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 106)". Server only, nothing new on the screen. The owner deploys it.

- **The fault is real.** On a throwaway database with invented books, places, a note and a draft, the row of the newest
  migration was deleted from `knex_migrations`. The code from before stopped at the start with "duplicate column name:
  device". With the checks it starts, and of 18 tables only `knex_migrations` differs: its row is back.
- **Four migrations look first now:** four times `hasTable` in the jukebox's, `hasColumn` for each of the five columns
  in the three others, inside the transaction they had. Names, order and what they make stay the same.
- **The test runs over the whole list,** so a later migration is covered when it is added. The list runs up to a
  migration, its row goes, and the server's own `runMigrations` runs. Then all names are recorded, the schema equals that
  of a start nobody stopped, and no foreign key is broken. One more test runs the four again over one row in each of
  their tables, and four cases drop one column of two, which is what a repair by hand can leave.
- **A fifth migration fails too, and stays as it is.** The test failed for the four of this brief and for
  `20260906000000-ward-cutover.ts`, which makes `profile_selections` without looking. This brief keeps that file closed.
  The test names it as left out, and it is item 11 of [the kept-list todo](../../todos/what-the-kept-list-brief-left.md).
  Only a new database whose first start is stopped at that point is concerned.
- **Each of the nine checks was broken once** in a scratch copy, and a test failed each time: "starts again after" the
  migration for a table or a column taken without looking, "adds … alone" for a check that looks at the other column.
- **The schema of a new database,** printed by the `sqlite3` program (3.54.1), is the same 67 lines before and after.
- **The glossary said "must NOT be idempotent" as well** and is brought in line. The same sentence stands in the comment
  at the top of the baseline migration, which this brief keeps closed.
- **Checks:** the API's tests (419), `check:fast` and `check:conventions` pass. The full `npm run check` runs once for
  briefs 106 to 110, after the last of them, and is recorded in [brief
  110](../todo/110-a-test-run-can-leave-the-catalog-alone.md).
