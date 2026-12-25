---
title: What the ask-first, import and music-fetch briefs left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 111](../briefs/todo/111-a-fetched-songs-name-always-fits.md), [brief
113](../briefs/todo/113-the-raw-html-parser-moves-to-9-2-2.md) and [brief
114](../briefs/blocked/114-a-question-in-the-jukebox-is-answered-with-cancel.md) (waits for its drawing).

Seen by the builder of briefs 56, 62 and 64 and by the check after them. None of it was changed.

1. **The Jukebox's question says "No" where every other one says "Cancel"** (`ConfirmStep` in
   `apps/web/src/jukebox/controls.tsx`).
2. **What holds "nothing is removed before the answer" is browser specs,** `removing.spec.ts` and
   `converted-copy.spec.ts`. They are outside `npm run check`, so a change that sends the request again at once passes
   the gate.
3. **A fetched song's file name can still pass the limit after the cut.** yt-dlp's own cleaning turns `/` and `:` into
   look-alike characters of three bytes each, after the template has cut the artist to 50 bytes and the title to 147
   (`yt-dlp.service.ts`). Read, not tried.
4. **`hast-util-raw` is locked at 9.1.0 beside the forced `parse5` 8.** That pair drops the text that ends a raw HTML
   block in Markdown; 9.2.2 doesn't. No tracked Markdown file here has such a block today. `npm update hast-util-raw`
   repairs it.
5. **For a builder:** `check:fast` doesn't run the checked models, so a change to `server.ts` or `library/service.ts`
   fails only the full gate. Browser specs keep rows between runs on one scratch database: tag invented titles per run.

**Not tried by briefs 56, 62 and 64:** a phone, a fetch from the real YouTube, a book from the real Project Gutenberg,
the image build.
