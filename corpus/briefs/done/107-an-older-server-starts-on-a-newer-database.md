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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 107)". Server only, nothing new on the screen. The owner deploys it.
From that image on, the one before an upgrade can be put back. The images that are out there now still refuse.

- **The fault is real.** The tree from before the newest migration (the commit before brief 94) was started on a
  throwaway database that has it, and stopped with "The migration directory is corrupt, the following files are
  missing: 20261224000000-progress-page-turn". No table changed.
- **With the one setting the same tree starts.** It signs in, lists the three invented books and saves a reading place.
  A copy of today's code without the newest migration does the same.
- **Every row that the walk didn't touch is the same,** compared table by table over all 18: one session more, one
  reading place changed, nothing else. `knex_migrations` keeps the row that the older list doesn't know. Today's code
  then started on that database again and read the place the older one had saved.
- **The test** makes a column and a record from a made-up later server, starts again, and compares the schema, the
  records and the row. It failed with Knex's sentence before the change, which is also what taking the setting out does.
- **The rule stands on [api-layering.md](../../wiki/api-layering.md):** a migration only adds, and one that doesn't
  needs its own plan for going back. Nothing checks that but a review.
- **The checked model** covers `bootstrap.ts`. No step of it changed: all its configs gave the recorded result in a
  `run`, then `sync`.
- **Checks:** `migrations.test.ts` (14), the API's tests, `check:fast` and `check:conventions` pass. The full
  `npm run check` runs once for briefs 106 to 110, after the last of them, and is recorded in [brief
  110](110-a-test-run-can-leave-the-catalog-alone.md).
- **Not run:** two real images, one put back over the other.

## Note (2026-12-26)

An audit found that the texts said more than is true. The code is the same, but for a comment on `runMigrations`. In a
second commit whose subject ends in "(brief 107)".

- **"A migration only adds" holds from here on,** not for the whole folder. The baseline, the Ward cutover, the orphan
  prune and local accounts drop or delete something. Every image that has the setting lists all four, so none
  of them can be the unknown one.
- **A newer sign-in library is an exception.** It keeps its own list, `auth_migrations`, and refuses a database that is
  ahead of it. On a scratch database with a made-up version 99 there, the server stopped with `SchemaTooNewError`, and
  nothing in the database changed. So the image from before a release with a newer schema of that library can't be put back.
- **An older server leaves newer columns as they are.** On a scratch database the tree from before the newest migration
  saved a new place in a row that had a `device` and a `turn`, and both kept their old values.
- **The checked model** covers `bootstrap.ts`: `run`, then `sync`.
- **Checks, for the repair of brief 106 and this note:** the full `npm run check` exits 0 after the last change of
  code, with 1116 tests (647 in the typesetting engine, 436 in the API, 33 in the web app). The image was not built.
