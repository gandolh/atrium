# Brief 61: Converting again no longer deletes first

**Depends on:** none. Task 55 models conversions; build this one before it.

**Builder:** Sonnet: a deletion.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

A book can be converted again by deleting the converted copy and converting. There is a second, hidden way to do it,
and it goes.

`POST /library/:id/convert?force=1` (`apps/api/src/features/library/service.ts:188-197`, `routes.ts:333,348`,
`apps/web/src/lib/library-api.ts:36-38`) deletes the converted book first and then asks to convert. If another
conversion is running, the answer is "busy", and the copy is gone while the book still says "Ready to read as EPUB".
No page, test or document uses the option.

## Decisions

All settled. None is open.

- **Delete the option** in the route, the service and the web client.
- **`DELETE /library/:id/convert` followed by a new conversion stays the way to do it again.**
- **`?force=1` in an old address is ignored.**

## Files you OWN

- `apps/api/src/features/library/service.ts`, `apps/api/src/features/library/routes.ts`,
  `apps/web/src/lib/library-api.ts`

## Files you must NOT touch

- `apps/api/src/features/library/convert.service.ts`

## What to do

1. Search for `force` in both apps once more, then delete it.
2. Test that converting a converted book keeps its copy.

## Acceptance

- `npm run check` exits 0. Deploy step: `all`, the owner's.
