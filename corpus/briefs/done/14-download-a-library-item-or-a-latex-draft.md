# Brief 14: Download a library item or a LaTeX draft to your computer

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-11-29 the owner asked for "download functionality (like download to PC) for the resources and work in progress
latex".

Today a library item's file is only streamed for the reader and the players. `GET /library/:id/file` sends it
`inline` with an id-based name (`apps/api/src/features/library/routes.ts:206`). A LaTeX draft can be compiled and its
PDF viewed `inline` (`latex/routes.ts:753-763`), but neither the draft's source nor its PDF can be saved. The pieces
exist: `zipProjectTree` (`latex/service.ts:621`) zips a draft's tree for publishing, and Notes already sends a PDF as an
attachment with an ASCII `filename=` and a UTF-8 `filename*=` (`notes/routes.ts:107`, `note-pdf.service.ts:300`).

## Decisions

All settled. None of them is open.

- **Library items (books, music, video):** a Download action on the item's card menu and on its detail view. It saves
  the stored file as it is, named from the title, plus the author for books: `Title - Author.epub`. It uses the
  same route with `?download=1`, which switches the disposition to `attachment`. No second file route.
- **A book with versions** downloads the version the reader is on, as the reader does today.
- **LaTeX drafts:** two actions in the editor's toolbar and on the draft's row in the LaTeX list. **Download source**
  gives a `.zip` of the draft's tree (`zipProjectTree`, the same files a published version carries). **Download PDF**
  gives the last successful compile. It is disabled, with the reason on its title, when the draft has never compiled.
- **Names:** the Notes helper's `filename=` plus `filename*=` pair, moved somewhere both features import, so Romanian
  titles survive.
- **Who can download:** whoever can open the item or the draft today. The routes keep their profile checks.

## Files you OWN

- `apps/api/src/features/library/routes.ts`, `apps/api/src/features/latex/routes.ts` (a source zip route), the shared
  disposition helper, with tests
- the library card menu and detail view, the LaTeX toolbar and list row in `apps/web/src/`
- `corpus/` pages for this brief: the outcome, `log.md`, a line each in the library and LaTeX wiki pages

## Files you must NOT touch

- The reader, the players, publishing, `library.db`'s schema.

## Steps

1. The `?download=1` disposition, the source-zip route and the shared name helper, with tests (a Romanian title,
   a version, someone else's draft refused).
2. The web actions.
3. Try each download in the dev app: a book, a song, a video, a draft's zip (unzip it and compile it locally) and its
   PDF.

## Acceptance

- [ ] The tests pass, including the refused cases.
- [ ] In the dev app each download saves a file with the right name and opens; the draft's zip unzips to the tree the
      editor shows.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-11-29 (owner): download to the computer for the resources and the work-in-progress LaTeX. Zip plus PDF for
  drafts, the file naming and the `?download=1` switch are the controller's calls.

## Outcome

Built 2026-11-30 by a brief builder in a cloud Linux container (not the laptop). No board calls: brief-board isn't
reachable from that machine.

- **API** (commit a5e6064). `GET /library/:id/file?download=1` switches the disposition to `attachment`, named
  `Title - Author.ext` for a book with an author, else the title (a version downloads as a `.pdf` named from the
  book). `GET /latex/:id/pdf?download=1` does the same under the draft's title. `GET /latex/:id/source.zip` is new:
  `zipProjectTree`, a 409 `PROJECT_TREE_TRUNCATED` if the walk is cut short, the same profile check as every
  other draft route. The name helper moved from Notes to `apps/api/src/lib/content-disposition.ts`
  (`attachmentDisposition`): an ASCII `filename=` with accents folded (`Încercări` becomes `Incercari`) plus the
  UTF-8 `filename*=` with `'()*` escaped; Notes' export uses it too. Tests are in `apps/api/test/download.test.ts`
  (a Romanian title, a version, a foreign version id, someone else's draft refused for the zip and the PDF, a draft
  that never compiled).
- **Web** (commit 5710063). A Download item in the library card menu (disabled offline, like Look up), and a
  `Download` menu (source `.zip`, PDF) on the editor's header and on each row of the LaTeX list. The PDF item is
  disabled with its reason on its title when the draft has never compiled (the editor knows from the PDF query, the
  list from `compileStatus === "none"`). The editor flushes its pending buffer before the source download. Saves go
  through a plain anchor (`lib/save-download.ts`), so a video streams to disk and the page stays put.
- **In the dev app** (a scratch copy, Chrome for Testing, UTF-8 locale): the EPUB saved as
  `Amintiri din copilărie - Ion Creangă.epub`, the song as `Cântec de leagăn.mp3`, the video as `clip.mp4`, all
  byte-identical to what was uploaded; a draft titled "Teză de încercări" saved as `Teză de încercări.zip` (one
  `main.tex`, identical to the project's file on disk) and `Teză de încercări.pdf` (`%PDF-`), and the row on the LaTeX
  list saved the PDF too.

### Acceptance

- Met: the new tests pass, refused cases included (`download.test.ts`, 11 tests).
- Met, with one gap: each download saves a file with the right name and opens; the zip unzips to the tree the editor
  shows. Not done: compiling the unzipped tree on this machine (no TeX installed). The app's own engine compiled the
  same `main.tex` and the PDF download was that compile.
- Met: `npm run check` exits 0 (Node 24.22.1, `VITE_API_URL` from `.env.example`); `bash corpus/lint.sh` passes.

### Deviations

- **No Download on a "detail view".** The brief asks for one, but atrium has none: an item opens in the reader
  (books) or the player frame (music, video), and the brief's Files you must NOT touch lists both. The card menu
  carries the action for every kind. If the owner wants it in the reader or player chrome too, that is a small
  follow-up that needs the go-ahead to touch those files.
- `scripts/conventions.json` gained a `GET /latex/:id/source.zip` entry and the `GET /latex/:id/pdf` reason now
  says it declares its query (binary routes need an entry, `.claude/rules/server.md`).
- The shared helper is new behaviour for Notes' export as well: the ASCII fallback now folds accents instead of
  dropping the letter, and `filename*` escapes `'()*`.

### Owner steps

`node cli.ts atrium all` from the vps-deploy checkout.

Commits: a5e6064, 5710063, and the closeout
Checks run: `npm run check` (exit 0), `apps/api/test/download.test.ts` (11 pass), `bash corpus/lint.sh`, a Playwright
drive of every download in the dev app
Checks skipped: compiling the unzipped tree locally (no TeX on the machine); the sepia and dark themes of the new
menus (the menus use the same classes as the card's existing menu)
Owner steps: `node cli.ts atrium all` from the vps-deploy checkout
