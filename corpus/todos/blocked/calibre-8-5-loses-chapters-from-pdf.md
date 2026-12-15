---
title: Calibre 8.5 loses chapters turning a PDF into an EPUB
created: 2026-12-14
status: open
blocked-by: Debian ships a calibre that keeps those chapters, or Debian 12's support nears its end (2028-06-30)
tags: [conversion, image]
---

# Calibre 8.5 loses chapters turning a PDF into an EPUB

Brief 45 meant to move the image to Debian 13, which brings calibre 8.5 in place of Debian 12's 6.13. On 2026-12-14
both images were built from the official Node bases and converted three Gutenberg books both ways, as uid 1000 with
the app's arguments (`--enable-heuristics` for PDF to EPUB). EPUB to PDF came out the same. PDF to EPUB kept every
word, picture and Romanian letter, but 8.5 lost chapters that 6.13 kept, so by the brief's rule the image stayed on
Debian 12 (372e9b7).

| Book (Gutenberg) | Chapters, calibre 6.13 | Chapters, calibre 8.5 |
| --- | --- | --- |
| Pride and Prejudice (1342, no images) | 63: all 61 chapters, each label led by its picture caption | 60: chapters XXVII and XXVIII missing (the PDF reads "CHAPTERXXVII", no space), the labels cleaner |
| Alice, illustrated by Rackham (28885), 38 pictures | 6: front matter and the end, no chapter | 13: chapters I to XII |
| Caragiale, Nuvele (64597), Romanian | 12: the five story titles and their parts | 6: four of the five stories named "pag. 5", "pag. 43" and so on, their parts gone |

The same happens whichever calibre wrote the PDF. Atrium's own grade only counts text per page, so both versions
grade `ready`.

Close this when a calibre that Debian ships keeps those chapters: rebuild the image on that Debian, run the three
books again (the steps are in [the dependency audit](../../wiki/dependency-audit.md)), and move the image. Or close it
if the owner decides the move is worth the loss, since 8.5 does better on the Alice. Debian 12's long-term support
runs to 2028-06-30.

Parked 2026-12-15 on the owner's word: wait for a better calibre rather than accept the loss (rejected: move to
Debian 13 now; calibre from its own installer on Debian 13).
