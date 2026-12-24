---
title: What the LaTeX publishing move found
created: 2026-12-24
status: open
---

Left by brief 63 (saving to the gallery and deleting a version are in `features/latex/publish.service.ts`). The move
changed nothing on purpose, and its tests pin three of these as they are today. Worth one brief: a save that fails
leaves nothing half-done.

1. **A second save that fails at the book's row keeps the new PDF as the library file.** The version is taken back,
   the row keeps the old size, and the file on disk is the new one. Pinned by a test.
2. **A first save that fails at the project's link leaves the book's row behind,** with no file and no version, and
   answers 500. Pinned.
3. **When moving the readers' places to the new version fails, the answer is 500** although the version, its files
   and the library file are saved. Pinned.
4. **The rollback's own steps aren't guarded.** One removal that throws skips the rest, and its error replaces the
   first one. Read, not tested.
5. **The rollback removes a cover that can't be there.** The cover is the last thing a save writes.
6. **Deleting a version removes its rows before its files, with no way back.** A file that can't be removed stays on
   disk with no row.

A direction for the brief, to check against the code first: the rows of a save (the version, the book, the link, the
readers' places) go in one transaction after the files; if it fails, the files of this save are removed, each removal
on its own, and the library file is put back from the version before; nothing answers as failed once the rows are in.
For a delete, rows first is the safer order: a file left over is logged and the delete is answered as done.

Smaller:

7. **`routes.ts` has 609 lines, not the 560 brief 63 asked for.** The number was the file minus both whole blocks.
   The three version routes could become a plugin of their own.
8. **The publish service takes the Fastify request,** for the log and for `writeLibraryArtifacts`. The layering page
   says a service doesn't know the request. It needs `library/service.ts` to take a logger instead.
