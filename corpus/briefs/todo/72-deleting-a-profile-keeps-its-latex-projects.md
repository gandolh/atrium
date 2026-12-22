# Brief 72: Deleting a profile keeps its LaTeX projects

**Depends on:** none.

**Builder:** Sonnet: one more table in a move that exists.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

Deleting a profile deletes its LaTeX projects, and nothing on the screen says so.

The dialog says "Their reading progress will be permanently removed"
(`apps/web/src/profiles/ManageProfiles.tsx:337-348`). Notes are counted and moved to the default profile. LaTeX
projects are neither: `deleteAccountProfile` removes their rows and then their folders
(`apps/api/src/features/profiles/service.ts:103-125`). A test on 2026-12-22 deleted a profile with one project and no
notes: 204 at the first click, no question, and the source files were gone. A draft that was never published exists
nowhere else.

## Decisions

All settled. None is open.

- **LaTeX projects move to the default profile, as notes do.** Nothing a person wrote goes away with a profile.
- **The first request answers 409 when there are notes or projects,** with both counts. The error keeps its name,
  `PROFILE_HAS_NOTES`, and gets a `projectCount`.
- **The dialog names both:** "Ana has 3 notes and 2 LaTeX projects. Deleting will move them to Default. Reading
  progress is still permanently removed." What is zero is left out.
- **The folders on disk stay where they are.** They are named by the project's id, not by the profile.
- **The move and the delete are one transaction.** A compile that runs goes on.

## Files you OWN

- `apps/api/src/features/profiles/service.ts`, `routes.ts`, `apps/api/src/db/latex-store.ts`, a test beside
  `apps/api/test/notes-list.test.ts`
- `apps/web/src/profiles/ManageProfiles.tsx`, `profile-errors.ts`

## Files you must NOT touch

- `apps/api/src/features/latex/`

## What to do

1. Test the four cases: nothing, notes only, projects only, both.
2. Move the projects, delete the loop that removes the folders.
3. Write the dialog's sentence.

## Acceptance

- After the delete, the project opens under the default profile, compiles, and its files are on disk.
- `npm run check` exits 0. Deploy step: the API, then the web app, the owner's.
