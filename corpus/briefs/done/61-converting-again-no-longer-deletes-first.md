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

## Added 2026-12-22 by brief 55

- Brief 55 was built first. Its model of a conversion reaches this bug (`Converting.today-again.cfg` in
  `.claude/skills/verify-conversions`), and with the option gone the rule holds (`Converting.today-no-again.cfg`).
- The bug has a replay: the group "converting again with ?force=1 while another book is converting" in
  `apps/api/test/convert.replay.test.ts`. After the change its rule passes, so remove `expectFailure` there. That covers
  step 2.
- `service.ts` is covered by the model, so `npm run check` asks for a look at it. Follow "When a finding is fixed" in
  the skill.

## Outcome (2026-12-22)

Built in the commit whose subject ends in "(brief 61)", as decided. The route calls `startConvert` itself now, because
`requestConvert` did nothing else without the option.

- **Test:** the replay's group lost its `expectFailure`. Its first step expected "busy", which was the bug's own answer.
  Now `?force=1` on a converted book, with another conversion running, answers 200 with that converted book, and the
  copy is still there. On the old service both tests fail (409, no copy).
- **Model:** "convert again" stays in it as a request the code no longer has. `Converting.deletes-first.cfg` keeps it
  beside all the other fixes and still breaks `StatusIsTrue`. `Converting.today-no-again.cfg` holds.
- **Deploy:** the API and the web app, the owner's. Either one can go first: an old page never sent the option.
