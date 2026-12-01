---
summary: What an unslop pass would change in Atrium's UI text and look, researched 2026-12-01 (brief 16, nothing changed). The words have one dominant tell, the dash (32 of 41 Change rows); 63 findings, 41 Change, 5 Owner, 17 Keep, with no AI vocabulary, no exclamation mark and no emoji. The look is nearly clean (detector 2 hits on 155 files; 15 judged findings, 8 Change (12 todo rows), 0 Owner, 7 Keep). The Change rows wait in the todo for the owner's go.
updated: 2026-12-01
---

# AI tells in Atrium's text and look

Research for [brief 16](../briefs/todo/16-find-the-ai-tells-in-the-ui-text.md). Nothing outside `corpus/` changed. The Change
findings, with every row, are in [the todo](../todos/unslop-the-ui.md), which waits for the owner's go. Quoted strings are
copied from the source as of 2026-12-01.

**The approved design** used below is the copy in `design/estate-redesign/`: its twin screens in `work/atrium/twins/*.html`
(library, notes and reader, light and dark, plus the direction sheet's states strip), `manifests/atrium.board-notes.md`,
`directions/atrium.md`, the critic's file and the controller's rulings in `critiques/`. It draws the library, the
notes list and the reader. It does not draw the LaTeX editor, the Jukebox, Discover, the note editor, the login page,
the account page, the profile picker or the dialogs. `shots/` holds today's screens from before the redesign, so
nothing was taken from it.

## Summary

| Part | Measure | Count |
|---|---|---|
| Words | UI strings read (hand count, each ternary branch and template literal once; an estimate from a 755-line extract) | about 450 |
| Words | Files | 153 `.ts` and `.tsx` files in `apps/web/src/` grepped; about 45 read by hand around their string sites; `index.html` and `vite.config.ts` read whole; the API's error sites read where the screen shows them (`index.html` has no meta description) |
| Words | Findings | 63: 41 Change, 5 Owner, 17 Keep |
| Words | Change and Owner, by pattern | 13 (dashes): 32. 11 (one thing, two names): 3 Change, 3 Owner. 23 (padding): 4. 27 (vague or no next step): 1 Change, 1 Owner. 17 (title case): 1. 19 (curly quotes): 1 Owner |
| Look | Files given to the detector | 155 (89 `.tsx`, 64 `.ts`, 1 `.css`, 1 `.html`) |
| Look | Detector hits, by rule | 2: `side-tab` 1, `border-accent-on-rounded` 1; the same 2 with `--no-config --no-design-system --no-inline-ignores` |
| Look | Judged findings | 15: 8 Change (12 todo rows, the pulse finding being 5), 0 Owner, 7 Keep (the 2 hits are among them) |

Atrium has little slop of the loud kind. There is no AI vocabulary, no exclamation mark, no emoji in a string and no
"Oops", and the empty states and errors name a cause and a next step. The one tagline is the manifest's "open and enjoy
anywhere". The one mechanical tell is the dash: 31 string lines use an em dash as a join, plus one en dash, almost all
in sentences the board never drew. The look follows the board; the slop is in the screens it never drew (the LaTeX editor, the Jukebox and
the note editor) and in two drifts: skeletons that pulse where the board drew them still, and a PWA manifest colour that
missed the gray ground.

## What was searched

- **Words.** `apps/web/src/` (153 `.ts` and `.tsx` files, no test files live there), `apps/web/index.html`,
  `apps/web/vite.config.ts` (the manifest), and the API's messages that reach the page. Those are read through three
  functions that show a server string: `messageFor` in `reader/chrome/ConvertControl.tsx`, `libraryErrorMessage` in
  `reader/chrome/VersionPicker.tsx` and `latexErrorMessage` in `latex/latex-api.ts`. Not searched: tests, comments, the
  corpus, seed data, `packages/typeset/` diagnostics, titles and metadata, and the docs app.
- **Greps.** `—`, `–`, `…`, curly quotes and their `&rsquo;` forms, `!` inside strings, symbol and emoji ranges, the AI
  vocabulary (the skill's lists plus additionally, crucial, delve, enhance, seamless, robust, leverage, utilize,
  empower, elevate, unlock, journey, vibrant, effortless, powerful, simply, easily, enjoy, beautiful, stunning), and
  the UI phrases `Oops`, `Whoops`, `Uh oh`, `Successfully`, `Something went wrong`, `Please `, `Welcome to`,
  `Get started`, `Let's`, `Click here`, run again over `index.html`, `vite.config.ts` and the API message sites. Matches: `Successfully` once, `Please ` three times, `Something went wrong`
  twice, and the manifest description's `—` and "enjoy"; no `!`, no vocabulary hit (`perfect-freehand` is an import), no emoji. A title-case grep found only proper
  names and one real case. Then the string sites were read, with every name the interface uses for one thing.
- **Look.** On 2026-12-01, from the repo root:
  `node <run folder>/impeccable/scripts/detect.mjs --json apps/web/src apps/web/index.html`. Stderr was empty, so it
  did not run degraded (exit code 2; I did not look up what it means, and the JSON lists the 2 hits). The same with `--no-config --no-design-system
  --no-inline-ignores`: the same 2 hits, so there was nothing extra to rule on. The repo has no impeccable config file and
  no `DESIGN.md` (it has a `PRODUCT.md`, which the detector does not load). The detector reads `.tsx`, `.ts`, `.css` and
  `.html`, so all 155 files were in scope; Atrium has no PHP or other template. The `.epub` and `.pdf` test fixtures
  under `src` are not text. The JSON stayed in the session scratchpad. The stylesheet, the shell and the main screens were then read
  against the product slop test.
- **Left out.** Rendered checks (contrast, overflow, motion in a browser): they need a running app.

## The words, before and after

Change findings, one or two per pattern. The todo has all 41 rows.

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/library/LibraryHome.tsx:285` | `as a cover — or import a free classic` | `as a cover, or import a free classic` | 13 |
| `apps/web/src/library/OfflineBanner.tsx:8` | `You&rsquo;re offline — showing only the books you&rsquo;ve downloaded.` | `You&rsquo;re offline. Showing only the books you&rsquo;ve downloaded.` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:161` | `reads better on a phone — no pinch-zoom, no side-scroll.` | `reads better on a phone, with no pinch-zoom or side-scroll.` | 13 |
| `apps/web/src/routes/read.tsx:148` | `Couldn't load the reader — the app may have updated.` | `Couldn't load the reader. The app may have updated.` | 13 |
| `apps/web/src/profiles/profile-errors.ts:36` | `Names must be 1–24 characters.` | `Names must be 1 to 24 characters.` | 13 |
| `apps/web/src/notes/NotesList.tsx:121` | `write — with a pen, highlighter, and text.` | `write, with a pen, highlighter, and text.` | 13 |
| `apps/web/src/library/UploadZone.tsx:32` | `Unsupported file type. Please upload a book (PDF/EPUB)` | `Unsupported file type. Upload a book (PDF/EPUB)` | 23 |
| `apps/web/src/library/LibraryHome.tsx:226` | `Is the API running? Please try again.` | `Is the API running? Try again.` | 23 |
| `apps/web/src/latex/DiagnosticsPanel.tsx:41` | `Compiled successfully.` | `Compiled.` | 23 |
| `apps/web/src/library/UploadZone.tsx:209` | `"Add to Library"` | `"Add to library"` | 17 |
| `apps/web/src/library/LibraryHome.tsx:300` | `Browse Gutenberg` | `Browse catalogs` | 11 |
| `apps/web/src/jukebox/use-jukebox.ts:65` | `Couldn't reach atrium. Try again.` | `Couldn't reach Atrium. Try again.` | 11 |
| `apps/web/src/latex/latex-api.ts:157` | `fallback = "Something went wrong."` | `fallback = "Something went wrong. Try again."` | 27 |
| `apps/api/src/features/library/convert.service.ts:159` | `Only one conversion runs at a time — try again in a moment.` | `Only one conversion runs at a time. Try again in a moment.` | 13 |
| `apps/web/vite.config.ts:79` | `books, music, and video — open and enjoy anywhere.` (the manifest description) | `books, music, and video, open anywhere.` | 13, 27 |

Why each group:

- **Dashes (32 rows).** An em dash joins two sentences or sets off an aside in 31 string lines in 15 files, and one en
  dash makes a range (`1–24`). Two of the strings are drawn with the dash (`NotesList.tsx:121` and `read.tsx:278`), so
  only the dash changes there. The board drew the empty library with a comma where the code has a dash
  (`LibraryHome.tsx:285`). Every proposal splits the sentence or uses a comma and keeps each fact.
- **Padding (4 rows).** "Please" in front of an instruction (`UploadZone.tsx:32`, `LibraryHome.tsx:226,227`) and
  "successfully" on the compile result, which the other branch (`Compiled with 2 warnings.`) never needs.
- **Title case (1 row).** The dropzone's heading is "Add to Library" in the code and in the drawn sheet, while its own
  section label (`UploadZone.tsx:184`) says "Add to library" and D63 made labels sentence case. It is a drawn string, so
  only the capital changes.
- **Names (3 rows).** The empty library offers "Browse Gutenberg" where the board drew "Browse catalogs", the same
  place the rail calls "Browse catalogs" (`Rail.tsx:36`). The product is "Atrium" everywhere but in two messages that say
  "atrium".
- **Vague (1 row).** The LaTeX fallback says only "Something went wrong." where the auth fallback adds "Try again."

Keep rows (17 findings, some rows cover several; each has its reason):

| File and line | Text | Reason |
|---|---|---|
| `apps/web/src/library/LibraryHome.tsx:283` | `Nothing here yet`, "Add a book, a track or a video and it shows up here as a cover" | Drawn word for word on the states strip (only the dash at 285 differs) |
| `apps/web/src/auth/messages.ts:4-38` | about 22 sign-in and account messages | Plain, each names the cause and the next step |
| `apps/web/src/auth/messages.ts:24` | `Something went wrong. Try again.` | The fallback for a code the app does not know; it has a next step |
| `apps/web/src/auth/LoginPage.tsx:50` | `Your library, notes and reading, where you left them.` | Names three things the app holds; no feeling word |
| `apps/web/src/profiles/ProfilePicker.tsx:32` | `Who&rsquo;s reading?` and "Pick a profile to continue." | A title that asks the one question on the page |
| `apps/web/src/routes/discover.tsx:170` | "it may still be importing it. Try again in a minute." | An honest cause with a next step; the API's "Please retry" at `apps/api/src/features/catalog/routes.ts:27` and `:58` never reaches the screen (`discover/CatalogResultCard.tsx` draws its own text) |
| `apps/web/src/reader/chrome/ConvertControl.tsx:184` | "Come back anytime; the button keeps checking on its own." | A fact about the button, not a flourish |
| `apps/web/src/latex/PublishDialog.tsx:101` | "This document doesn't compile, so there's nothing to publish." | Cause and next step |
| `apps/web/src/jukebox/JukeboxPage.tsx:85,113,120` and `QueuePanel.tsx:57`, `PlaylistPanel.tsx:53,81` | Jukebox help and empty states | Each says what the thing does or what to do next |
| about 40 `Loading…`, `Saving…`, `Signing in…` strings | Progress with an ellipsis | The ellipsis marks a wait; the board draws `Loading…` forms |
| `apps/web/src/latex/latex-api.ts:164-185` and the API's `message` and `error` text read by the screen | Server errors such as "Version not found." | Plain causes, except the dash at `convert.service.ts:159` (Change); a person reads them only through the three functions listed above |
| `apps/web/src/pwa/UpdateToast.tsx:16`, `notes/NoteEditor.tsx:532`, `profiles/ManageProfiles.tsx:339-346`, and the proper names (Ward, Calibre, Project Gutenberg, Discord) | Plain notices and dialog text | Each states a cause, a state or what is removed |
| aria-labels and titles | "Back to library", "Places", "Switch profile" and the like | Short labels, one name each |
| `apps/web/src/library/UploadZone.tsx:215` | `Drag & drop a book, MP3, or video (MP4/WebM), or click to browse` | Drawn word for word |

## The look, before and after

Detector hits first (each has a verdict), then what it could not see. The todo has all rows.

| File and line | What is there | Fix or reason | Verdict, rule |
|---|---|---|---|
| `apps/web/src/latex/DiagnosticsPanel.tsx:115` | `border-l-2` stripe, coloured danger on line 116, on an error row | Drop the stripe; colour the message `text-danger` | Change, detector `side-tab` |
| `apps/web/src/latex/LatexEditor.tsx:625` | `rounded-t-card border-b-2` on the active pane tab | Standard active-tab underline; the rounding only shapes hover and focus. The editor is not drawn | Keep, detector `border-accent-on-rounded` (the rule fits a card, not a tab) |
| `apps/web/src/latex/LatexFileTree.tsx:223` | `border-l-2` stripe, coloured accent on line 224, on the open file | Drop it; background, weight and `aria-current` already mark the row | Change, side-tab family (undetected) |
| `apps/web/src/jukebox/PlaylistPanel.tsx:125` | `border-l-2` stripe, coloured accent on line 126, on the current track | Drop it; the title turns accent and the row has `aria-current` | Change, side-tab family (undetected) |
| `apps/web/src/library/UploadZone.tsx:204` | A 56 px `bg-paper-container` tile around the upload glyph, over the heading (also at 153) | Draw the bare glyph, as the sheet does | Change, icon tile over heading |
| `apps/web/src/library/LibraryHome.tsx:360` | `motion-safe:animate-pulse` on the skeleton, and on Notes, LaTeX, Discover and Jukebox loading blocks | Remove; the board drew "a still skeleton, no shimmer" | Change, gratuitous motion |
| `apps/web/src/notes/NoteEditor.tsx:1089` | Tool icons typed as characters: `glyph: "▄"` (also ⌫ on 1090, ▢ ≣ ▦ on 1095 to 1097, ✕ on 920, ▾ on 1009) | Use the SVG icons the file already has for the nibs | Change, characters as icons |
| `apps/web/src/jukebox/PlaylistPanel.tsx:49` | `"+ Add songs"` | Plus icon beside the word, as the drawn `Add` button | Change, characters as icons |
| `apps/web/vite.config.ts:84` | `theme_color: "#eeeae2"` and the same colour as background_color on 85 | `"#eceef1"`, as `apps/web/index.html:11` | Change, drift from the gray ground |
| `apps/web/src/reader/chrome/SearchPanel.tsx:121`, `routes/discover.tsx:159` | `motion-safe:animate-pulse` on a "Searching…" line | A gated progress cue, not a dot or a glow | Keep |
| `apps/web/src/components/ui/Dialog.tsx:45`, `Drawer.tsx:48` | `bg-black/40 backdrop-blur-md` scrim | A modal scrim over the page, not a card | Keep |
| `apps/web/src/library/CoverCard.tsx:88` and the rail, band and bars | 1 px edges with `shadow-l1` | Drawn; the board's contrast table needs the edge, and its critic dismissed the thin-border hit | Keep, approved look |
| `apps/web/src/auth/AccountSettings.tsx:60` | Section cards with `border-line-soft/70 p-5` | Not drawn; a bordered group is the usual form for a settings page | Keep |
| `apps/web/src/components/Rail.tsx` and `BottomBar.tsx` | Neutral icons, one tinted current place | Drawn, and the judges asked for it | Keep, approved look |
| `font-display` on headings and empty-state titles | Newsreader for titles, Archivo for labels | The D33 type split and the drawn sheet | Keep |

The manifest check. The gray decision of 2026-11-29 is recorded in [design.md](design.md) ("Cool gray neutrals", brief 15,
`paper` is `#eceef1`). `apps/web/index.html:11` has `theme-color` `#eceef1`, which matches; brief 15 (its done file, line 82) updated only that meta. `apps/web/vite.config.ts:84-85`
still has `theme_color` and `background_color` as `#eeeae2`, the old warm paper, so an installed app opens its splash
and its title bar on beige. That is the one gray miss; the Change row is in the todo. The manifest sets one colour, so the
dark ground (`#111316`) is not covered by it and the page has no dark `theme-color` either; that is a missing feature, not
drift, and is left out.

Searched and not found: gradient text, glows or halos, the purple-to-blue palette (the accent is `#2b5185`), eyebrow
chips, numbered section labels, bounce easing, pulsing dots, all-caps body text and tracked capitals (D63 removed them).

## Owner calls

1. **Curly apostrophes.** 16 lines in 11 files use `’`, `“ ”` or `&rsquo;`; about 55 string lines in about 24 files use
   a straight `'` (a grep count). The board set apostrophes typographic in every line, while the skill's pattern 19 says
   straight. This is the estate-wide call; keep it estate-wide. Atrium's code is mixed, so the board's choice is half
   done. Recommendation: keep (the approved board chose curly) and take no action in this pass.
2. **"Remove" or "Delete".** Both screens call `useDeleteBook`, which takes a book out of the library for good
   (`LibraryHome.tsx:89` and `JukeboxPage.tsx:44`). The cover menu calls it "Remove" (`apps/web/src/library/CoverCard.tsx:218`, drawn), the Jukebox calls it "Delete"
   (`apps/web/src/jukebox/PlaylistPanel.tsx:182`, with the prompt "Delete from atrium for everyone?").
   - Keep both: "Remove" is what the board drew; the Jukebox row says it deletes for everyone.
   - Use "Delete" in the cover menu, which changes a drawn label.
   - Recommendation: keep both, and take the capital A of Atrium in the Change row.
3. **"Discover" or "Browse catalogs".** The page's own heading is "Discover" (`apps/web/src/routes/discover.tsx:103`,
   the glossary's term); the rail and the library's button say "Browse catalogs" (`apps/web/src/components/Rail.tsx:36`,
   drawn). The glossary's `_Avoid_` line for Discover names "browse" and "catalog".
   - Keep both: the label says the act, the heading names the page.
   - Rename the heading to "Browse catalogs", or the rail to "Discover" (both change a drawn or settled name).
   - Recommendation: keep both and add "Browse catalogs" to the glossary entry's text.
4. **"Warm" or "Sepia".** The same theme is "Warm theme" in the rail (`apps/web/src/components/ThemeSwitch.tsx:12`,
   drawn) and "Sepia" in the reader (`apps/web/src/reader/chrome/ThemePicker.tsx:6`, and the design page).
   `apps/web/e2e/theme.spec.ts:12,53,55` asserts "Warm theme" and "Theme: Warm".
   - Keep: the board drew both names for two different pickers.
   - Use one name; the rail's change moves those three e2e lines.
   - Recommendation: keep; the two pickers are in different rooms.
5. **A developer instruction in a user error.** "The API may be offline. Start it with npm run dev and refresh."
   (`apps/web/src/library/LibraryHome.tsx:273`, `notes/NotesList.tsx:111`, `latex/LatexList.tsx:61`) is drawn word for
   word on the library and notes states.
   - Keep: the household's owner runs the app and the line says what to do.
   - Reword to "The API may be offline. Try again in a minute."
   - Recommendation: keep.

## Found while reading
Outside the counts, because no pattern covers them:
- Middle dots join facts where the board banned them on tiles: `apps/web/src/latex/LatexFileTree.tsx:93` (`files · size`),
  `apps/web/src/latex/LatexEditor.tsx:552`, `apps/web/src/jukebox/PlaylistPanel.tsx:142` and
  `apps/web/src/jukebox/controls.tsx:76` (artist · album). The ban covers the drawn library tiles only.
- Two spellings: `recolour` (`apps/web/src/profiles/profile-errors.ts:34`) beside `Invert colors (dark)`
  (`apps/web/src/reader/pdf/PdfControls.tsx:61`) and a `Color` label (`apps/web/src/notes/NoteEditor.tsx:1121`).

## What the pass would do

- **Files.** Words: `library/LibraryHome.tsx`, `UploadZone.tsx`, `OfflineBanner.tsx`, `OfflineToggle.tsx`,
  `reader/chrome/ConvertControl.tsx`, `SearchPanel.tsx`, `routes/read.tsx`, `notes/NotesList.tsx`, `NoteEditor.tsx`,
  `latex/LatexList.tsx`, `PublishDialog.tsx`, `latex-api.ts`, `DiagnosticsPanel.tsx`, `profiles/ManageProfiles.tsx`,
  `profile-errors.ts`, `jukebox/PlaylistPanel.tsx` and `use-jukebox.ts`, all under `apps/web/src/`. Look adds
  `latex/LatexFileTree.tsx`, `routes/discover.tsx`, `jukebox/JukeboxPage.tsx` and `apps/web/vite.config.ts`.
- **Tests and selectors.** No unit test and no e2e spec asserts any Change string (greps over `apps/web/e2e`,
  `apps/web/src` and the API tests for each one). `apps/web` has no unit test files. The API's
  `apps/api/test/catalog-routes.test.ts` asserts "Please retry", which this pass leaves alone. Owner call 4, if taken,
  moves `apps/web/e2e/theme.spec.ts:12,53,55`.
- **Deploy.** `node cli.ts atrium all` from vps-deploy, because `convert.service.ts:159` is API text; without that row it is
  web only (`deploy`). The manifest change reaches an installed app on its next update.
- **Size.** Sonnet, two commits: the words (41 rows, 19 files), then the look (12 rows, 11 files). `npm run check` once at
  the end.
