# Brief 108: Saving to the gallery has its own routes and doesn't know the request

**Depends on:** none.

**Builder:** Sonnet: a move without a change in behaviour, held by the tests there are.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

The file with the LaTeX routes is 609 lines long, and the service that saves a document to the gallery is handed the
whole web request. The repo's own rules want smaller files, and services that don't know the request. This moves code
and changes nothing a person can see.

`apps/api/src/features/latex/routes.ts:535-609` has the three routes: save to the gallery, list the versions, delete
one. `publishProject` and `deleteVersion` (`apps/api/src/features/latex/publish.service.ts:59` and `:173-177`) take
the request for its log, the account's id and the profile's id. `writeLibraryCover`
(`apps/api/src/features/latex/service.ts:429-444`) takes it for the log alone. `corpus/wiki/api-layering.md:83` says
that a service must not know the request.

## Decisions

All settled. None is open.

- **The three routes go into a new file beside `routes.ts`, named after `publish.service.ts`,** as a plugin of its
  own, with the schemas only they use. The feature's index exports it, and `apps/api/src/app.ts:37` registers it next
  to `latexRoutes`. Paths, schemas and answers stay the same.
- **`publishProject` takes the project and an object with the account's id, the profile's id and the logger.**
  `deleteVersion` takes the two ids it has and the logger. `writeLibraryCover` takes the logger. The type is Fastify's
  `FastifyBaseLogger`, as in `apps/api/src/features/catalog/service.ts:2`.
- **The other helpers in `service.ts` that know the request stay** (`requireProject`, `pid`, `uid`, `sendFile`). They
  belong to the routes, and moving them is a different job.
- **Stored data stays as it is:** the steps of a save and of a delete keep their order (brief 91).

## Files you OWN

- `apps/api/src/features/latex/routes.ts`, `apps/api/src/features/latex/publish.service.ts`,
  `apps/api/src/features/latex/service.ts` (`writeLibraryCover`), `apps/api/src/features/latex/index.ts`, the new
  routes file, `apps/api/src/app.ts` (one line)
- `corpus/wiki/latex.md`, where it names the file of these routes

## Files you must NOT touch

- `apps/api/test/latex-publish.test.ts`, `apps/api/test/publish-positions.test.ts`, `apps/api/src/db/`

## What to do

1. Change the three functions and their callers.
2. Move the routes.
3. Bring the wiki line up to date.

## Acceptance

- `apps/api/test/latex-publish.test.ts`, `apps/api/test/publish-positions.test.ts` and
  `apps/api/test/route-schemas.test.ts` pass unchanged.
- `apps/api/src/features/latex/publish.service.ts` imports nothing named `FastifyRequest`.
- On a scratch server with an invented project, two saves and one deleted version leave the same files and rows as the
  code from before does.
- `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 108)". Server only, and nothing a person can see or a client can hear
changes. The owner deploys it with the next server deploy.

- **`publish.routes.ts` is a plugin of its own,** `publishRoutes`, with the three routes and the three schemas only they
  use. `routes.ts` has 516 lines. `idParams`, one line, stands in both files, as in the other features.
- **The service doesn't know the request.** `publishProject` takes the project and `{ accountId, profileId, log }`,
  `deleteVersion` the two ids and the logger, `writeLibraryCover` the logger. The steps and their order are the same.
- **Before and after were compared on scratch servers:** 19 steps on two invented projects, each on an empty data folder.
  Saves, a list of versions, deletes, a save and a delete that a refused row or a locked folder breaks, a draft that
  doesn't compile, two saves at once, and the 404s. Status, content type, length and body of every answer, the
  rows, the names and contents of every file, and the lines in the log are identical once ids, times and measured
  milliseconds are replaced.
- **The three tests the brief names pass unchanged** (58). The profile's id handed over as the account's, and the plugin
  not registered, were each tried in a scratch copy, and these tests failed.
- **One test is new, past the brief's list.** The other way round, the account's id replaced by the profile's, passed all
  three: a save would then go ahead while another project of the account compiles. `latex-compile.test.ts` has a case
  for it, "saving another project to the gallery gets the 409 too", which fails with the wrong id.
- **Checks:** the API's tests (421), `check:fast` and `check:conventions` pass. The full `npm run check` runs once for
  briefs 106 to 110, after the last of them, and is recorded in [brief
  110](../todo/110-a-test-run-can-leave-the-catalog-alone.md).
