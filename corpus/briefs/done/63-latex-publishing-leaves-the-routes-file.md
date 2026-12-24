# Brief 63: LaTeX publishing leaves the routes file

**Depends on:** none.

**Builder:** Opus: about 160 lines with a rollback by hand.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

`apps/api/src/features/latex/routes.ts` has 718 lines. Two of its handlers hold whole procedures, which move to a
service.

Publishing (539-662) and deleting a version (681-716) write several files and rows and undo them by hand when one step
fails. They sit between the plain routes for projects and files, and only a request can test them. The house rules
want thin handlers and warn past 400 lines.

## Decisions

All settled. None is open.

- **Both go to `apps/api/src/features/latex/publish.service.ts`.** Each returns a result, and the handler turns it
  into the status and body of today.
- **A pure move.** The order of the steps and the rollback stay. What looks wrong on the way goes into the outcome
  note.

## Files you OWN

- `apps/api/src/features/latex/routes.ts`, the new file and its tests

## Files you must NOT touch

- `apps/api/src/features/latex/compile.service.ts`

## What to do

1. Write tests through the routes first: a publish, a second version, a failure in each step, a version deleted.
2. Move.

## Acceptance

- Those tests pass before and after, unchanged. `routes.ts` is under 560 lines.
- `npm run check` exits 0. Deploy step: the API with the next change, the owner's.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 63)". Nothing a person sees changes. It goes out with the next API
deploy, the owner's.

- **Both procedures are in `publish.service.ts`:** `publishProject` and `deleteVersion`. Each returns a tagged outcome
  and the handler picks today's status and body from it. The steps, their order and the rollback were moved line for
  line.
- **`routes.ts` has 609 lines, down from 726. It is not under 560.** The two blocks were 165 lines together, and the
  route declarations, their response schemas and the status for each outcome stay in the routes file (about 60 lines).
  The brief's number was the file's length minus both whole blocks. Going lower means moving the three version routes
  into a plugin of their own, which this brief didn't decide.
- **The tests are `apps/api/test/latex-publish.test.ts`,** 26 through the routes: a first save, a second version, a
  document that doesn't compile, a stranger's project, each write failing once in a first save and in a second one,
  and versions deleted. They passed on the old routes file twice and on the new one, with the same bytes. They
  compile with the repo's own engine, so no LaTeX program is needed. The file takes about a minute.
- **How a step is made to fail:** a row by a trigger that refuses it; a file by a folder that is read-only; a folder by
  taking it away and making its parent read-only; the archive, whose name isn't known before the save, by a link that
  leads nowhere, placed from a database callback as the version's row goes in.
- **Each rollback step was taken out once** (eight breaks, also the raced save and both halves of a deleted version),
  and a test failed each time.

What looked wrong on the way, left as it is and pinned by a test where the list says so:

1. A second save that fails when the book's row is updated takes the version back but leaves the new PDF as the
   library file. The row keeps the old size. (Pinned.)
2. A first save that fails when the project is linked to its new book answers 500 and leaves the book's row behind,
   with no file and no version. (Pinned.)
3. When moving readers off the old version fails, the answer is 500 although the version, its files and the library
   file are saved. The places stay on the old version. (Pinned.)
4. The rollback's own steps are not guarded. If one removal throws, the rest is skipped and its error replaces the
   first one. A versions folder that can't be written would leave the book's row of a first save. (Read, not tested.)
5. The rollback removes a cover that can't be there: the cover is the last thing a save writes, and a failure there
   is swallowed.
6. Deleting a version removes its rows before its files and has no way back: a file that can't be removed stays on
   disk with no row.
7. The new service takes the Fastify request, for the log and for `writeLibraryArtifacts`. The layering page says a
   service doesn't know the request; `service.ts` wasn't this brief's to change.
