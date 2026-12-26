---
title: What the reading-place and lookup-pause briefs left open
created: 2026-12-24
status: promoted
tags: [reader, reading-place, tests]
---

# What the reading-place and lookup-pause briefs left open

Promoted on 2026-12-25 to [brief 97](../briefs/done/97-a-page-turned-elsewhere-stays-when-any-book-opens.md), [brief
101](../briefs/done/101-a-page-of-an-older-version-outlives-the-tab.md) and [brief
112](../briefs/todo/112-the-tests-no-longer-measure-the-machine.md).

Seen by the builder of briefs [87](../briefs/done/87-the-page-you-turned-last-wins.md) and
[88](../briefs/done/88-the-musicbrainz-pause-counts-from-the-last-request-let-through.md) on 2026-12-24. Nothing here
was changed.

- **Home may never open the copy that was read last: seen in a browser now.** The first item of
  [the earlier todo](what-the-converted-copy-and-version-briefs-left.md) holds. Read the original to page 3, switch to
  the EPUB copy, turn two pages, go Home and open the book: the original opens at page 3, at once and after a reload.
  The list row already carries the copy's time, so the copy never counts as newer.
- **A book that isn't one of a pair still loses a page turned elsewhere.** The write 1.2 seconds after the opening
  replaces a page turned on another device in that time (`flush` in `apps/web/src/lib/use-progress-sync.ts`). Brief 87
  repaired this for a converted pair only. Brief 97 repaired it for every book on 2026-12-25.
- **A page that could be neither kept nor sent is lost when the tab closes.** It is held in memory until the network is
  back or Home opens. Brief 101 keeps it in the browser since 2026-12-26, when its version is known.
- **Three API tests compare real time.** `apps/api/test/jukebox.test.ts` measures with `Date.now()`, so a clock that is
  set back or forward can fail it. `write-races.test.ts` and `reading-place.test.ts` compare real time too, with wide
  margins.
- **`apps/web/e2e/document-place.spec.ts` sets no phone clock in its table of cases,** so a clock step can fail them.
  Seen on 2026-12-25: the clock was 35 seconds behind for 15 seconds, and one case of the 47 failed. Alone it passed 10
  times of 10. With the phone's clock put 35 seconds back it failed 2 times of 2, on the code from before brief 98 too.
  [Brief 112](../briefs/todo/112-the-tests-no-longer-measure-the-machine.md) has it.
- **`check:fast` doesn't run the conventions check.** A circular import between two files in `lib/` shows only in the
  full gate; `npm run check:conventions` finds it sooner.

**Not tried by briefs 87 and 88:** a real phone, Safari, Firefox, the image build. The four browser specs last ran
before a change that only moved a type import.
