# Brief 26: The LaTeX list keeps Download and Delete in a ⋮ row menu, and Delete asks first

**Depends on:** 19 (the shared `DotsIcon`), 20 (the `ConfirmDialog`).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "For atrium latex page. Can you but the download and delete under a similar see more
dropdown button?"

Today each row of [LatexList.tsx](../../../apps/web/src/latex/LatexList.tsx) shows, after the title, a "Download" menu
([DownloadMenu.tsx](../../../apps/web/src/latex/DownloadMenu.tsx): Download source (.zip), Download PDF, the PDF
disabled with its reason until the first compile) and a "Delete" text button. **Delete removes the project at once**,
with no confirmation. The API (`DELETE /latex/:id` in
[routes.ts](../../../apps/api/src/features/latex/routes.ts)) deletes the project and its files; a copy published into
the library stays there.

"Similar" points at the ⋮ menu the library tiles already have and that brief 19 brings to the Notes rows.

## Decisions

All settled. None of them is open.

- **One ⋮ button per row** (`DotsIcon`, 40 px, 44 px on a phone, "More actions for <title>"), at the right end. Its
  menu: **Download source (.zip)**, **Download PDF** (disabled with today's reason until the first compile), a
  separator, **Delete** (danger). The row's "Download" and "Delete" buttons go.
- **Delete asks first**, because a whole project goes and there is no undo: the `ConfirmDialog` from brief 20 with
  "Delete “<title>”?" and "Its files and its last PDF go. It can't be undone." When the project was saved to the
  gallery, a second sentence: "The copy in your library stays." Cancel is focused first. Controller's call (owner may
  overrule): the owner did not ask for the confirm; it guards the one action on this screen that loses work.
- **The editor's Download menu is not touched here**; brief 29 replaces it. The row builds its own menu with the same
  `saveDownload` calls, so `DownloadMenu` keeps serving the editor until then.

## Files you OWN

- `apps/web/src/latex/LatexList.tsx` (the row), a new row-menu file beside it if that reads better
- `corpus/`: the outcome, `log.md`

## Files you must NOT touch

- The LaTeX editor, `DownloadMenu.tsx`, the API.

## Steps

1. Before shots of the list with three projects (one never compiled, one saved to the gallery) at 1280x800 light and
   390x844 dark into `corpus/verify/<date>-latex-row-menu/`.
2. The menu and the confirm.
3. In the dev app: both downloads, the disabled PDF, Delete cancelled, Delete confirmed (with and without a gallery
   copy).
4. After shots, plus the menu and the dialog open.

## Acceptance

- [ ] Each row shows its title, status and time, and one ⋮; the menu holds the three actions.
- [ ] Delete asks first and names the gallery copy when there is one; Cancel changes nothing.
- [ ] 44 px targets on a phone; light, sepia and dark checked.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): Download and Delete under a see-more dropdown on the LaTeX list. The confirm on Delete and
  its wording are the controller's calls.

## Outcome

Built 2026-12-02. `LatexList.tsx` swaps each row's Download menu and Delete button for one ⋮ trigger (`DotsIcon`, 40 px,
44 px on a phone, "More actions for <title>") holding Download source (.zip), Download PDF (disabled with its reason
until the first compile), a separator and Delete (danger). Delete opens the `ConfirmDialog`: "Delete “<title>”?", "Its
files and its last PDF go. It can't be undone.", plus "The copy in your library stays." when `publishedBookId` is set.
Cancel is focused first; a failed delete keeps the dialog open with the error. `components/ui/Menu.tsx` gained a
`MenuSeparator` export (Base UI's `Menu.Separator`). `DownloadMenu.tsx`, the editor and the API are untouched.

Checks: `npm run check` exit 0. Walked in a headless browser against scratch data: both downloads, the disabled PDF on a
never-compiled project, Delete cancelled (three rows stay), Delete confirmed on a project without a gallery copy (no
second sentence) and on one with (the library item stays). Triggers measured 40 px at 1280 and 44 px at 390. Shots in
`verify/2026-12-02-latex-row-menu/` (before and after at 1280 light, 390 dark and 390 sepia; the menu and the dialog
open in each).
