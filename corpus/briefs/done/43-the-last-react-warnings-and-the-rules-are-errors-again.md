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

## Outcome (2026-12-14)

Built in 8215ccd (the specs, first), a3d7edf (notes), 3f4e384 (the note kit and the motion hooks), 4355b34 (opening a book or song, uploads, the player, the Jukebox and Discover) and 90faac5 (the rules). `npx eslint apps/web/src` reports nothing, and the `atrium/react-compiler-rules-warn` block is gone, so the four rules are errors again: a planted ref write and an effect's setState fail as errors.

- **The specs.** `apps/web/e2e/notes-state.spec.ts` walks ink, a text box and a new title written just before leaving, a second note opening without the first one's ink, ink the server refused coming back as a recovered copy that saves once restored, and a folded folder staying folded after a reload. The Jukebox case went in its own file, `apps/web/e2e/jukebox.spec.ts`, not in `notes-state`: it plays atrium's half of the Jukebox inside the test, so no bot account is needed, and walks Join, Play, Pause and Next, then the channel picker as the bot's channels change. Both passed three times over on the code before the fixes. On the final code they, `writing-assist.spec.ts`, `motion.spec.ts`, `reader-state`, `progress`, `focus`, `swipe`, `theme` and `overflow` pass. A throwaway probe also opened an uploaded MP3 in the player, reported a missing one as gone, and uploaded two files through the library's field.
- **Notes.** The editor takes its first title and pages from the note while rendering, once. The owner, the recovered copy and the latest draft reach the save through refs written in an effect or in their setter. The folded folders are read for the profile while rendering, so the list no longer draws every folder open for a moment first.
- **A real bug, fixed:** a save refreshed the notes list but not the note's own cached copy, which is what the editor starts from. A note opened again in the same visit showed what it held when first opened, and new ink there saved over the strokes in between. A save now puts the note it returns in the cache. The spec has a case for it that fails on the old code. One window is left: a note reopened before the save made on leaving it has answered still starts from the copy before.
- **The motion hooks** read `prefers-reduced-motion` with `useSyncExternalStore`; the note kit keeps its own copy. The sheet's pinch reads its transform from a ref written in a layout effect.
- **Opening a book or song**: the idle and media statuses are worked out while rendering, and a book's status is set by the open that is running, keyed on the book, the profile and the attempt. **Uploads** call the stable `mutateAsync`. **The player** reads its hand-off position once, as state. **The Jukebox's channel picker** and **Discover's search field** follow their source while rendering.

**Checks run:** the specs above, `npm run check` passed: lint 0 errors, 298 warnings (314 before), typeset 647, API 216 (2 skipped), web 18. The todo [the rules and flags left lowered for now](../../todos/the-rules-and-flags-left-lowered-for-now.md) lost its last item and is closed. brief-board was not available in this session. **Owner steps:** deploy Atrium (web), with briefs 41 and 42.
