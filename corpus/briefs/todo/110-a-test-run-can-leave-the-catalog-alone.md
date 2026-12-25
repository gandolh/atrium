# Brief 110: A test server can start without fetching the catalog

**Depends on:** none.

**Builder:** Sonnet: one optional setting.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A server with an empty data folder fetches the whole public catalog of Project Gutenberg when it starts. A builder who
empties that folder between runs fetches it each time. One optional setting turns the fetch off.

`startCatalogRefresh` (`apps/api/src/features/catalog/refresh.service.ts:146-165`) opens the copy that is there,
checks at once whether a new one is due, and checks again every hour. `apps/api/src/server.ts:133` calls it at every
start.

## Decisions

All settled. None is open.

- **`CATALOG_REFRESH=off`, read in `apps/api/src/config.ts`.** Unset, or `on`, is today's behaviour. Any other value
  stops the start with the message the other settings give, so a typing mistake can't switch it off or on unseen.
- **With `off` the copy that is there is still opened,** so Discover works from it. Only the check and the hourly
  timer are left out, and one line in the log says so.
- **The setting is looked at inside `startCatalogRefresh`,** so `apps/api/src/server.ts` doesn't change. That file is
  covered by a checked model.
- **Stored data stays as it is:** with `off` the catalog's file is never written.

## Files you OWN

- `apps/api/src/config.ts`, `apps/api/src/features/catalog/refresh.service.ts`,
  `apps/api/test/catalog-refresh.test.ts`
- `.env.example`, `docs/getting-started.md` (the table with `GUTENBERG_SOURCES`), `corpus/wiki/discover.md`
  ("Refresh")

## Files you must NOT touch

- `apps/api/src/server.ts`

## What to do

1. Write the test: with the setting off and a fake fetch, a start with no copy asks for nothing, and one with a copy
   opens it.
2. Make the change and the three doc lines.

## Acceptance

- The existing tests in `apps/api/test/catalog-refresh.test.ts` pass unchanged.
- A scratch server on an empty folder with `CATALOG_REFRESH=off` writes no catalog file in two minutes, and its log
  has the line. With `CATALOG_REFRESH=of` it doesn't start and names the setting.
- `npm run check` exits 0.
