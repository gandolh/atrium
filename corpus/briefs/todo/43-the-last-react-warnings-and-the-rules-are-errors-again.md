# Brief 43: The last 16 React warnings, and the rules are errors again

**Depends on:** 41 and 42, because the last step turns the rules back into errors for the whole web app.

**Builder:** Opus.

**Before you start:** run `brief-board guide`.

## Context

The last of three briefs on React's compiler warnings in Atrium's web app ([41](../done/41-the-latex-editors-react-warnings.md) has the why). It covers notes, the note kit, the jukebox, the shared hooks and Discover. Then the four rules become errors again, so no new one can come in.

## The 16 places (read 2026-12-12)

Under `apps/web/src/`:

- `notes/NoteEditor.tsx`: state in an effect at 129, refs at 143, 146 and 149. `notes/NotesList.tsx`: 681. `notes/use-notes.ts`: a ref at 87.
- `note-kit/NoteSheet.tsx`: a ref at 72. `note-kit/lib/motion.ts`: state in an effect at 16. `lib/motion.ts`: the same at 37.
- `lib/use-hydrate-book.ts`: 77 and 91. `lib/use-library.ts`: a ref at 67.
- `jukebox/NowPlaying.tsx`: 165 and 170. `player/use-playback-element.ts`: a ref at 42.
- `routes/discover.tsx`: 31.

## Decisions

All settled. None is open.

- **The fixing order and "no disabled rule" are brief 41's.**
- **Both `motion.ts` hooks read `prefers-reduced-motion`** with `useSyncExternalStore` over `matchMedia`. The note kit keeps its own copy: it may become a library and imports nothing of the app.
- **The tests:** `writing-assist.spec.ts` and `motion.spec.ts` cover some of this. Add a `notes-state.spec.ts`: write in a note, leave and come back, and find the text saved; open a second note without seeing the first one's strokes. Add a jukebox case: play, pause, next. Both pass on today's code first.
- **The rules go back:** the block `atrium/react-compiler-rules-warn` leaves `eslint.config.js`.

## Files you OWN

- The files above, `apps/web/e2e/notes-state.spec.ts` (new), `apps/web/e2e/fixtures.ts` (additions only)
- `eslint.config.js` (that one block)
- `corpus/todos/the-rules-and-flags-left-lowered-for-now.md` (its last item goes, so the todo closes), `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- `apps/web/src/latex/`, `apps/web/src/reader/`, the API

## Acceptance

- `npx eslint apps/web/src` reports no `react-hooks/refs`, `set-state-in-effect`, `immutability` or `preserve-manual-memoization`, with the rules as errors.
- The new specs pass before and after the fixes.
- `npm run check` passes.

## Owner steps

- Deploy Atrium.
