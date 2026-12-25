---
title: What the unused-exports, note-marks and note-PDF briefs left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-25 to [brief 118](../briefs/blocked/118-reset-zoom-stands-above-the-bottom-bar.md) (waits for its
drawing).

Left by briefs 65 (exports nobody uses go), 70 (a tap leaves a dot, a text box shows every line) and 71 (Romanian
letters stay in a note's PDF). None of it blocks them.

1. **At 390 px the "Reset zoom" button of a note lies under the bottom bar and can't be tapped**
   (`apps/web/src/note-kit/NoteSheet.tsx`, the button's `bottom` style). Seen in brief 70's walk; worth a brief.
2. **No test holds that the note's font is embedded whole** (`subset: false` in
   `apps/api/src/features/notes/note-pdf.service.ts`). Brief 71 says a subset font leaves the page empty in Poppler;
   with the Poppler of the build machine a subset font still drew and read back, so the fault could not be shown and
   the test that couldn't fail was taken out.
3. **Poppler warns "Mismatch between font type and embedded font file"** on a note's PDF and draws it right. Other
   readers were not tried.
4. **The text of a note's PDF is read back with Poppler's `pdftotext`,** and the test skips where that program is
   missing. A machine without it checks nothing of brief 71's text.
5. **Brief 70's six browser tests are outside the gate** (`apps/web/e2e/note-marks.spec.ts`), and no real phone or
   stylus was tried: the pinch and the pan are Chromium's touch events.
6. **`hasOfflineBook` stays exported:** `apps/web/src/lib/use-hydrate-book.ts` has used it since brief 68, so brief
   65's list was one name too long. knip still lists 122 unused exports and 100 unused types as warnings.
7. **For the image:** `@pdf-lib/fontkit` has to install for `apps/api`, and the typesetting fonts have to be in the
   image, or a note with text can't be exported.
8. **For a builder:** a test that names a program or package the repo doesn't list (`pdftoppm`, `pdfjs-dist`) fails
   only in `check:conventions`, which `check:fast` skips. Taking code out of a file a checked model covers
   (`db/library-store.ts`) fails there too: `.claude/skills/verify-conversions` says what to run. After reloading an
   open note, wait for the text box or the list's "Open" button before the next step.
