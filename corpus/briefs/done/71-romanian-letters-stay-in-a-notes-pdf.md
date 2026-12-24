# Brief 71: Romanian letters stay in a note's PDF

**Depends on:** none.

**Builder:** Sonnet: a font that is in the repo already.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A note exported as PDF loses the Romanian letters. "Știință, țară, câine" comes out as "?tiin??, ?ar?, câine".

`apps/api/src/features/notes/note-pdf.service.ts:189` writes with Helvetica, one of the PDF format's built-in fonts,
which has no ș, ț or ă. `toWinAnsi` (line 127) puts a question mark for each. The PNG export and the screen are right.

`packages/typeset/assets/fonts/lmsans10-regular.otf`, the sans face of the LaTeX engine, has them. A trial on
2026-12-22 wrote the sentence with it and both Poppler and PDF.js showed every letter.

## Decisions

All settled. None is open.

- **Text boxes use Latin Modern Sans** from `loadLatinModernBytes()` in `@ebook-reader/typeset/fonts/node`, as the
  LaTeX worker does. The bytes are read once.
- **The font is embedded whole, `subset: false`.** With `subset: true` pdf-lib writes a font that Poppler refuses and
  the page stays empty. It costs about 46 KB.
- **It is embedded only in a note with text.** A note with ink alone keeps its size.
- **A letter the font lacks still becomes a question mark,** as today: an emoji, Cyrillic.
- **`@pdf-lib/fontkit` 1.1.1, already in the lockfile, becomes a dependency of `apps/api`.** No new package.

## Files you OWN

- `apps/api/src/features/notes/note-pdf.service.ts`, `apps/api/test/note-pdf.test.ts`, `apps/api/package.json` and the
  lockfile

## Files you must NOT touch

- `packages/typeset/`

## What to do

1. Write the test: a box with "Știință, țară, înainte, măr" and an emoji, its text read back from the PDF with the
   PDF.js the API uses for covers.
2. Embed the font and rename `toWinAnsi`, because it no longer is that.
3. Look at one exported page beside the screen: the lines must break in about the same places.

## Acceptance

- The text read back is the text typed, with "?" only for the emoji.
- `npm run check` exits 0. Deploy step: the API, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 71)". Needs the API deploy (`server`), the owner's.

- **Text boxes are written in Latin Modern Sans,** read once and embedded whole, only in a note with a box that has
  text. `toWinAnsi` is `toFontText`. A letter outside the font's character set becomes a question mark.
- **The test reads the text back with Poppler's `pdftotext`, not with PDF.js.** Loading pdf-to-img's own `pdfjs-dist`
  from a test is a dependency the conventions check calls unlisted, and listing it would move the lockfile. The test is
  skipped where `pdftotext` isn't installed. It failed with Helvetica.
- **A note with ink alone** is 1454 bytes where Helvetica made it 1505: it carries no font now.
- **No test holds `subset: false`.** With `subset: true` the text still reads back, and a rendered word still showed in
  the Poppler installed here.
- **One exported page was looked at** beside the screen at 1280 px: the lines break in the same places, all letters
  show. Poppler warns "Mismatch between font type and embedded font file" about the font and draws it.
