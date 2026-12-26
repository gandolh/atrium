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

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 110)". Server only, and a server without the setting does what it did.
The owner deploys it with the next server deploy and sets nothing.

- **`CATALOG_REFRESH` is read in `config.ts`:** unset, empty and `on` are today's behaviour, `off` turns the fetch off, and
  anything else stops the start, also `OFF`, `false` and `0`. Empty counts as unset, as for the other optional settings.
- **With `off`** the copy on disk is opened and searched, however old it is. Nothing is asked for and nothing is
  written. The log says "CATALOG_REFRESH is off: the Gutenberg catalog is neither fetched nor refreshed".
- **A copy that can't be opened** stays as it is too, and the log no longer promises a new one in that case. The brief
  didn't name it.
- **On a scratch server with an empty folder and `off`** the folder held only the library's database after 125 seconds,
  and the log had the line. With `CATALOG_REFRESH=of` the server stopped with exit code 1 and "CATALOG_REFRESH: expected
  on or off, got "of"".
- **The nine new tests start a process of their own** (`test/fixtures/start-catalog-refresh.ts`), because a setting is read
  once, when the server starts. A fake fetch counts, and 31 days pass on the process's own clock. Seven of the nine
  failed before the change, and the two for `on` and empty hold what was there. Each of five rules was broken once in a
  scratch copy and a test failed.
- **The existing tests of the file pass unchanged.**
- **Checks, for briefs 106 to 110 together:** the full `npm run check` exits 0 after the last change of code, with 1113
  tests (647 in the typesetting engine, 433 in the API, 33 in the web app). The image was not built.

## Repair (2026-12-26)

With `CATALOG_REFRESH=off` exported in the shell, which is what the setting is for, three older tests of
`catalog-refresh.test.ts` failed, and the full check with them. `test/setup.ts` pins the setting to `on` now, in a second
commit whose subject ends in "(brief 110)". The settings file doesn't replace a value that is set, so it can't change the
result either. The new tests give their own process its own value and still see it: the ones for `off` and for a
wrong value pass. The API's tests (436) pass with `off` exported and in a clean shell, and `check:fast` and
`check:conventions` pass. The full check wasn't run again for this one line of the test setup.
