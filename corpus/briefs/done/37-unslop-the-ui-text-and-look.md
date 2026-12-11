# Brief 37: Unslop Atrium's UI text and look

**Depends on:** 22, 29 and 31 (they already applied the rows of the todo that touched the note editor, the LaTeX editor
and the diagnostics panel), 16 (the text findings).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

[The AI-tells page](../../wiki/ai-tells.md) holds the findings and
[the todo](../../todos/unslop-the-ui.md) the row-by-row table. The rows are re-checked against today's source
(2026-12-11): line numbers have drifted, the strings have not. Rows the todo marks "Promoted: brief N" are skipped.
The pulse rows of `NotesList.tsx` and `LatexList.tsx` and the text row `NotesList.tsx` "write —" are still as quoted.

## Decisions

All settled, none open.

- **Owner, 2026-12-09:** "Go with recommended for all of them". The page's five owner calls are therefore: keep
  curly and straight apostrophes as they are (no action), keep "Remove" and "Delete", keep "Discover" and "Browse
  catalogs", keep "Warm" and "Sepia", keep the "Start it with npm run dev" line. The only action out of them is the
  capital A of Atrium in the two Jukebox strings, which the page's call 2 recommends.
- **Controller, 2026-12-11:** a row that changes an approved look stays out. None of these does: each look row brings
  the build back to what the board drew, and no later brief ruled otherwise (checked in `corpus/briefs/done/`).
- **Words:** apply every word row of the todo's tables that is not marked promoted, exactly as the todo proposes,
  grepping each quoted text first and noting a row already changed. That includes the API text
  (`convert.service.ts`, the three "Only one conversion runs at a time — try again" strings: the todo names line 159;
  the same wording is at the two sibling messages, change all three so the reader sees one voice), the manifest
  description, the `latexErrorMessage` fallback, `Names must be 1 to 24 characters.`, and "Browse Gutenberg" to
  "Browse catalogs". Strings in the same sentence as a changed one ("Reload to try again." etc.) stay.
- **Look:** drop `border-l-2` stripe on the Jukebox playlist row; drop the upload glyph's `bg-paper-container` tile
  (both places in `UploadZone.tsx`); remove `motion-safe:animate-pulse` from the skeleton blocks of `LibraryHome`,
  `NotesList`, `LatexList`, `routes/discover.tsx` (the three result-skeleton blocks) and the loading block of
  `JukeboxPage`; replace the "+ " in "+ Add songs" with `PlusIcon` from `components/places` beside the word.
  The pulse on text status lines ("Searching…", "Converting…", the Discover "Searching" status) and on the reader's
  skeleton is not in the todo and stays.
- **Tests move with their strings.** A grep of unit and e2e tests found no assertion on a changed string; the API
  test that asserts "Please retry" is left alone.

## Files you OWN

`apps/web/src/` files named in the todo (library, reader/chrome, routes, notes, latex, profiles, jukebox),
`apps/web/vite.config.ts`, `apps/api/src/features/library/convert.service.ts`, the todo, this brief, `corpus/log.md`,
`corpus/wiki/ai-tells.md` (a dated line that the pass is done).

## Steps

1. Before shots of the changed screens (empty library, library loading, Jukebox playlist, dropzone) at 1280x800 light
   and 390x844 dark.
2. The word rows (commit "Unslop the words").
3. The look rows (commit "Unslop the look"), then the after shots; look at them.
4. Prettier on the touched files, the tests of the touched files, the full check once.

## Acceptance

- [ ] No em dash left in any string the todo's word rows name; the changed strings read as the todo proposes.
- [ ] No stripe, tile or skeleton pulse left at the rows above; the playlist row still shows the current track by
      colour, the speaker icon and `aria-current`.
- [ ] Before and after shots at both sizes, looked at, with what was seen written in the outcome.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout: the API text changed as well as the web client.

## Outcome (2026-12-11)

Built as written. Every unpromoted word row of the todo changed (including the three `convert.service.ts` messages and
the manifest description), and the look rows: the playlist row's stripe, the dropzone's icon tile (both places; the
glyph is now `h-8 w-8`), the skeleton pulses of the library, Notes, LaTeX, Discover and Jukebox blocks, and the plus in
"Add songs" is now `PlusIcon`. The five owner calls took the page's recommendation (keep). Left alone: pulses on text
status lines and the reader's skeletons (not in the todo). Shots in the run folder, before and after, at 1280x800 light
and 390x844 dark (the theme forced with `data-theme`): the empty library has the bare accent glyph, "Add to library",
a "Browse catalogs" button and a comma in the sentence above; the loading blocks look the same as a still (a pulse is
not visible in a still); the Jukebox playlist's two rows keep their dividers and the button shows the plus icon beside
"Add songs". The current-track row was not shown (no Discord player in the scratch setup).

One commit for words and look, not two (the files overlap). `npm run check` exits 0 (typecheck, lint, format, conventions, test).
Ready for deploy: `node cli.ts atrium all`.
