# Brief 91: A save to the gallery that fails leaves nothing half-done

**Depends on:** none. Brief 63 is built: saving and deleting a version live in `features/latex/publish.service.ts`.

**Builder:** Opus: the order of files and rows on a path that fails, and three pinned tests that change on purpose.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from [what the LaTeX publishing move found](../../todos/what-the-latex-publishing-move-found.md),
items 1 to 6. Items 7 and 8 stay in the todo.

## Context

Saving a LaTeX project to the gallery writes four rows and three files, one after the other, each on its own:
the book (on a first save), the project's link to it, the version, the version's PDF and archive, the library file,
the book's size, and the readers' places on the version before. A step that throws is undone by hand. Brief 63 moved
this code without changing it and pinned what it does today:

1. A second save that fails at the book's row keeps the new PDF as the library file. The version is taken back and the
   row keeps the old size. `writeLibraryArtifacts` (`features/latex/service.ts:425`) writes the file, then the row.
2. A first save whose link to the project throws leaves the book's row behind, with no file and no version.
3. When moving the readers' places fails (`resetProgressOnVersion`, after everything else), the answer is 500 although
   the version, its files and the library file are saved.
4. The steps that undo a save aren't guarded: one removal that throws skips the rest, and its error replaces the
   first one.
5. The undo removes a cover that can't be there yet: the cover is the last thing a save writes.
6. Deleting a version removes its rows, then its files. When a removal throws, the answer is 500 with the rows gone.
   If it was the book's last version, the book stays with no version, and a second try answers 404.

## Decisions

All settled. None is open.

- **Files first, then every row in one transaction.** The service makes the version's id itself. It writes the
  version's PDF and archive, then the library file, then runs one transaction: the book's row and the project's link
  (first save), the version's row, the book's title and size, and the readers' places on the version before. Then the
  cover, which may fail and only logs, as today.
- **One store function holds the transaction:** `savePublishedVersion` in `db/latex-store.ts`. The store functions it
  uses take the transaction as an optional last parameter, the way `setConvertStatus` and `deleteBook` already do in
  `db/library-store.ts`. No SQL is written twice.
- **The link that changes no row rolls the transaction back** and the answer is "raced", as today. Nothing of the
  book stays.
- **The transaction returns what the answer needs:** the version's row, the book's row and the caller's place. No
  read runs after it, so nothing answers as failed once the rows are in.
- **When the transaction fails, this save's files go, each removal on its own:** the version's PDF and archive
  always; the library file on a first save. On a later save the library file is written back from the PDF of the
  version before, which is still on disk. A removal or a write-back that fails is logged with its path at `error`
  and doesn't stop the others. The error that reaches the caller is the first one.
- **A file step that fails before the transaction undoes the same way,** with no row to take back.
- **`writeLibraryArtifacts` is split:** writing the library file, the row's update (now inside the transaction) and
  the cover are three calls. Deleting a version, its other caller, uses the first two and the cover as before.
- **Deleting the last version is deleting the book.** The service counts first. When the version is the only one it
  calls `deleteBookWithArtifacts` and nothing else: that function lists the versions, deletes the book (the
  version's row goes with it, by the table's `ON DELETE CASCADE`) and removes the files. A second try after a
  failure finds either the whole book or none.
- **Deleting one of several:** the places and the version's row go in one transaction. Then the two files, each
  removal on its own; one that fails is logged with its path at `warn` and the answer is still "deleted". A file with
  no row is found by nothing and harms nothing. Then, when it was the newest, the library file follows, as today.
- **No sweep for left-over files** in this brief. If the log ever shows one, that is a todo.
- **Nothing a person sees changes** on a save or a delete that works: the same answers, the same words.

## Files you OWN

- `apps/api/src/features/latex/publish.service.ts`, `service.ts` (only `writeLibraryArtifacts`) and their tests
- `apps/api/src/db/latex-store.ts`, and the optional transaction parameter on the store functions the transaction
  calls (`db/library-store.ts`, `db/profiles-store.ts`), with their tests
- `corpus/`: the todo's items 1 to 6 closed, the page that describes publishing, the closeout

## Files you must NOT touch

- `features/latex/routes.ts` beyond what a changed signature forces, the compile service, the web app
- The table definitions: no migration

## What to do

1. Read the three pinned tests of brief 63 and name them. Rewrite each to the new rule and see it fail on today's
   code.
2. Add a test for each of items 2, 4 and 6 the same way: a store function or a file call made to throw once, then
   what is on disk and in the tables.
3. The transaction and the new order in `publishProject`. The undo, each step on its own.
4. `deleteVersion`: the last version, then one of several.
5. One save and one delete through the routes against a throwaway data folder, twice each: once clean, once with a
   failing step. List the files and rows after each.

## Acceptance

- A save that fails at any step leaves the tables and the three folders as they were before it. A test per step
  shows it: the version's two files, the library file, the transaction.
- A second save that fails leaves the library file byte for byte the PDF of the version before.
- A removal that throws during the undo doesn't stop the other removals, and the caller gets the first error.
- No path answers 500 after the transaction has committed.
- Deleting the last version leaves no row and no file of the book. Deleting it again after a failure answers 404 only
  when the book is gone.
- Deleting one of several with a file that can't be removed answers "deleted" and logs the path.
- A save and a delete that work give the same answers as before, word for word.
- `npm run check` exits 0. No migration.
