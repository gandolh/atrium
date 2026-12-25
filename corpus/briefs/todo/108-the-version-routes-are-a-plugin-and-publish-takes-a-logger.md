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
