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
