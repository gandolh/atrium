# Brief 65: Exports nobody uses go

**Depends on:** none.

**Builder:** Sonnet: deletions with a check after each.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

Ten exported names appear nowhere but in their own file. They go.

Found on 2026-12-22 by listing every export and searching the repo for its name, tests included:

- `apps/api/src/db/library-store.ts`: `getLinkedBook`
- `apps/api/src/db/profiles-store.ts`: `getProfilePreferences`
- `apps/api/src/features/latex/compile.service.ts`: `isCompilingLatexProject`, `removeLatexBuildArtifacts`
- `apps/api/src/features/library/calibre.service.ts`: `runEbookConvert`
- `apps/api/src/features/notes/note-pdf.service.ts`: `strokeOutlinePath`
- `apps/web/src/components/button-styles.ts`: `BUTTON_QUIET`
- `apps/web/src/lib/offline-store.ts`: `hasOfflineBook`
- `apps/web/src/lib/profile-colors.ts`: `PROFILE_TINT_VAR`
- `apps/web/src/library/grouping.ts`: `groupBooks`

One setting is gone too, and the docs still explain it: `GUTENDEX_BASE_URL` in `docs/getting-started.md:63` and
`.env.example:94-97`, and "via Gutendex" in the drawing of `docs/architecture.md:14`. The other way round, the code reads
`GUTENBERG_SOURCES` and `NOTE_MAX_MB`, and neither file names them.

## Decisions

All settled. None is open.

- **Delete the code, or only the word `export`** where the same file uses the name.
- **`removeLatexBuildArtifacts` goes.** Deleting a project removes its whole folder, the build files with it.
- **The docs name the settings the code reads,** with their defaults, and no other.

## Files you OWN

- The files above, `.env.example`, `docs/getting-started.md`, `docs/architecture.md`

## Files you must NOT touch

- `packages/`

## What to do

1. For each name, search the whole repo again, then delete.
2. Follow what becomes unused because of it, one level down.

## Acceptance

- None of the names is left, except where the file itself uses it.
- `GUTENDEX` stands in no file outside the history.
- `npm run check` exits 0. Nothing to deploy on its own.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 65)". Nothing to deploy on its own.

- **Nine of the ten names are deleted,** none of them used in its own file. `hasOfflineBook` stays exported:
  `use-hydrate-book.ts` has used it since brief 68, after the list was made.
- **One level down,** `groupBooks` took `BookGroup`, `UNKNOWN_GROUP` and the series ordering with it. `groupValueOf`
  stays, the search uses it.
- **The docs name `GUTENBERG_SOURCES` and `NOTE_MAX_MB`** with their defaults. `GUTENDEX_BASE_URL` is gone from them.
  The wiki still tells why Gutendex was left.
- **The conventions check** passed before. knip listed 132 unused exports and 101 unused types as warnings, one
  duplicate export and one hint; after, 122 and 100, and the rest the same.
- The checked conversion model covers `library-store.ts`. No step of it changed, so it was only synced.
