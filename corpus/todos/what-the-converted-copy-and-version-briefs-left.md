---
title: What the converted-copy and document-version briefs left open
created: 2026-12-23
status: promoted
tags: [reader, reading-place, conversion]
---

# What the converted-copy and document-version briefs left open

Promoted on 2026-12-25 to [brief 102](../briefs/done/102-home-opens-the-format-you-read-last.md), [brief
103](../briefs/done/103-closing-a-book-while-it-starts-breaks-nothing.md) and [brief
104](../briefs/done/104-a-missing-version-file-says-so.md).

Seen by the builder of briefs [84](../briefs/done/84-a-converted-copy-can-be-deleted.md) and
[86](../briefs/done/86-another-version-of-a-document-opens-at-its-own-page.md) on 2026-12-23. The first two and the
last were read in the code, not run. The third was seen and not traced.

- **Home may never open the copy that was read last.** `listLibraryForProfile`
  (`apps/api/src/features/library/service.ts`) gives the original's row the later of the two places of a pair, its
  own and the copy's. `routes/read.tsx` then asks whether the copy's time is later than that row's (`isNewer`), which
  with a fresh list it can't be. So the copy opens only with an old list, after "Switch to EPUB", or by its own
  address. Brief 84's context assumed the opposite. To settle: what Home should open for a pair, tried in a browser
  first, and whether the row's time or the reader's question is the one to change.
- **A downloaded book can open at an old page without a network.** `refreshOfflineSnapshots`
  (`apps/web/src/lib/offline-store.ts`) writes Home's older list over the place a download kept: page 1 where it was
  7, also when the server's answer came in time. Brief 81's model reads this function; this is a path for it to find.
- **"Couldn't load the reader" came up in 2 of 6 walks,** on opening the original from Home right after its copy was
  read. One run logged a TypeError on `removeEventListener`. The guess is epub.js being closed while it starts. The
  code is older than both briefs, and nobody has tried it on the code before them. It wants the diagnose skill: a
  loop that shows it first.
- **A page can be marked as sent that wasn't.** `markLocalProgressSynced` can mark a newer page as sent when the
  phone's clock goes back while an older page is on its way. Brief 81's third rule covers it.
- **A document's missing version file reads as a dropped connection.** The server says "Version file not found.", and
  the page says "The download didn't finish. The connection may have dropped." A book's missing file has had its own
  sentence since brief 84.
- **One rule of brief 84 has no test.** Without the list refresh in `useCancelConvert` (`apps/web/src/lib/use-library.ts`)
  every test still passes, because the page now settles on the original by name.

The first is a brief of its own once it is tried. The second and fourth go to whoever builds brief 81. The third is a
diagnose run. The last two are small and can ride with any reader brief.
