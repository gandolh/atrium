# Brief 99: Every page you leave by has its own count

**Depends on:** 98 (same files).

**Builder:** Opus: the count decides which page wins.

**Before you start:** run `brief-board guide`.

Filed 2026-12-25 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

The page you leave a book by is sent at once, with a count that was held back for it. Only one is held back. A second
page left in the same moment goes without a count, and an earlier write that is slow can then replace it.

`pageTurnAhead` (`apps/web/src/lib/offline-store.ts:68-72`) hands out the one count and then has none, until the next
page is kept. `countPageTurn` (`:79-90`) writes that one count as used in the browser's record. In `flush`
(`apps/web/src/lib/use-progress-sync.ts:184`) the second write on the way out gets null, and the server orders it by
arrival. Found by the check of brief 94, read in the code, not run.

## Decisions

All settled. None is open.

- **Eight counts are held back instead of one.** The browser's record names the highest of the eight as used, in the
  same transaction as today, so no count can be given out twice. `pageTurnAhead` hands them out one by one, lowest
  first, and gives null only after the eighth.
- **Eight,** because leaving, hiding and closing can each send, for a few books at most. A gap in the counts costs
  nothing: the server only asks which is higher.
- **When a page is kept, the new eight replace what is left of the old ones.** They are higher, so the order holds.
- **Stored data stays as it is:** the same record, with a higher number in it.

## Files you OWN

- `apps/web/src/lib/offline-store.ts` (`heldBack`, `pageTurnAhead`, `countPageTurn`, `putLocalProgress` and their
  comments)
- `apps/web/e2e/reading-place.spec.ts`
- `.claude/skills/verify-reading-place/model.json`, through the sync command only

## Files you must NOT touch

- `apps/api`, `packages/shared`

## What to do

1. Force it in a spec: hold every progress write back, leave by a page, turn and leave by a second before the first is
   kept, then let an earlier counted write arrive last. If you can't make the earlier page win, stop, write why, and
   repair nothing.
2. Make the change. The spec also reads the two writes' bodies: each has a `turn`, and the second one's is higher.
3. Run the model `verify-reading-place` with `check-models.mjs`, then sync it.

## Acceptance

- The spec fails on the old code and passes on the new.
- In a walk of ten page turns and three ways out, the counts sent never repeat and only go up.
- `apps/api/test/progress.replay.test.ts` passes unchanged. `apps/web/e2e/progress.replay.spec.ts` passes with five
  assertions and one title changed: they counted on one count held back (corrected on 2026-12-26, see the Outcome).
- The model run holds, and `npm run check` exits 0.

## Outcome (2026-12-26)

Built in the commit whose subject ends in "(brief 99)". Web only, nothing new on the screen. The owner deploys the web
app.

- **The fault is real.** Page 2 was turned and its write was slow. Page 3 and page 4 were left by, one right after the
  other, before either was kept. The server had page 4, then the write of page 2 arrived and replaced it.
- **Eight counts are held back** (`HELD_BACK` in `offline-store.ts`), as the Decisions say: named as used in the
  browser's record by the transaction that keeps a page, handed out one by one from the lowest, and none after the
  eighth. The record is the same, with a higher number in it. A page turn that is kept moves the count up by nine now,
  where it was two.
- **Four cases in `reading-place.spec.ts`:** the second page left before the first is kept, with the counts of both
  writes; the end of the supply, where the ninth write has no count and no id and the server takes it; two tabs of one
  browser that both leave, which never have the same count; and ten page turns with three ways out, whose counts only go
  up. The first three failed on the code from before. The fourth passed there too: it holds the rule for later.
- **Five assertions and one title of `progress.replay.spec.ts` changed,** because they counted on one count held back.
  The brief said the file passes unchanged, which the change can't do. No page, no place on the server and no order of
  writes in it changed:
  - The first page turn after an opening has the count 10, not 3, in three places (`FIRST_PAGE_TURN`): the browser whose
    places were cleared, and the write without a network with the one that goes later.
  - The second page on the way out has a count above the first one's, where it had none.
  - It has the browser's id, where it had none.
  - The title of that case is "goes with a count of its own when the page before it went the same way and neither was
    kept". It was "goes without a count when ...".
- **Each rule was broken once in a scratch copy, and a case caught it:** one count held back (three cases), only one
  of the eight named as used (two tabs), the same count handed out twice (three cases), a supply that never ends (the
  ninth write), and old counts that stay when new ones are held back (the second page, and the walk of ten page turns).
- **Stored places:** the four invented books of brief 96, kept by the code from before the four briefs. After a walk of
  a fifth book their records in the browser and their rows on the server were the same, field by field.
- **The model** has one count for each page and none held back, so no step of it changed: all fifteen configs gave the
  recorded result in a `run`, then `sync`. Its `SKILL.md` says eight now.
- **Checks:** `reading-place.spec.ts` (44), `progress.replay.spec.ts` (15), `downloaded-document.spec.ts` (25) and
  `document-place.spec.ts` (47) pass whole with one worker, `apps/api/test/progress.replay.test.ts` (5) unchanged. In a
  run before that one, "leaves the first page turn of a later visit to be taken" failed once with page 3 for page 4:
  that is [the older race](../../todos/a-list-that-is-being-handed-over-replaces-a-page-just-sent.md). The full
  `npm run check` exits 0 on the code of this commit, once for the briefs 96 to 99.
- **Not run:** a phone, and the image build.
