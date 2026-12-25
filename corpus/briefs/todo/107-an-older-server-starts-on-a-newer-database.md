# Brief 107: The server from before an upgrade can be put back

**Depends on:** 106 (same test file and page).

**Builder:** Opus: it decides whether the server starts.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When a new version of the server has upgraded the database, the version from before refuses to start on it. So a bad
release can't be taken back by putting the old image up again. This lets it start.

`runMigrations` (`apps/api/src/db/bootstrap.ts:22-28`) lets Knex compare the list in the code with the one in the
database. Knex stops with "The migration directory is corrupt, the following files are missing" when the database
knows more. Shown on 2026-12-24 with a throwaway database.

## Decisions

All settled. None is open.

- **`disableMigrationsListValidation: true` in `runMigrations`.** A migration here only adds, and the queries name
  their columns, so the older code goes on working. A server that doesn't start locks everyone out.
- **The rule this rests on goes onto `corpus/wiki/api-layering.md`,** beside the migrations: a migration only adds.
  One that removes or renames something needs its own plan for going back.
- **It holds from this version on.** An image built before it still refuses, and nothing here can change that.
- **Stored data stays as it is:** the setting skips a comparison and writes nothing.

## Files you OWN

- `apps/api/src/db/bootstrap.ts` (`runMigrations`), `apps/api/test/migrations.test.ts`, `corpus/wiki/api-layering.md`
- `.claude/skills/verify-conversions/model.json`, through the sync command only

## Files you must NOT touch

- `apps/api/src/db/migrations/`

## What to do

1. Write the test: after `runMigrations`, add a made-up later name to `knex_migrations` and run it again. See it fail
   with Knex's sentence.
2. Set the option.
3. Run `node vendor/house-style/bin/check-models.mjs run verify-conversions`, then the same with `sync`:
   `bootstrap.ts` is covered by that model.

## Acceptance

- The test fails before the change and passes after it.
- A real run: on a throwaway database that has every migration, a scratch copy of the code without the newest one in
  its list starts, signs in, lists the books and saves a reading place.
- After that run the made-up rows that the walk didn't touch are the same as before.
- `npm run check` exits 0.
