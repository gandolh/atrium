# Brief 19: Note rows keep their actions in a ⋮ menu, a note drags onto a folder, and Notes has a header card

**Depends on:** 17 (the band then always has the user button, so it can lose the Notes actions).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "On notes page, if the dir is root, then call it root instead of notes. Add 3 vertical
points icon and let us drag a note in a specific directory. Put the new folder and new note buttons in the header
(notes) and give it a card background. The 3 buttons of + folder, rename and delete should be in a see more menu like
a dropdown."

What [NotesList.tsx](../../../apps/web/src/notes/NotesList.tsx) does today:

- Every row shows its actions at rest. A note row: a native folder `<select>` (`MoveSelect`, whose root option reads
  "Notes") and Delete (immediate). A folder row: the same select, then "+ Folder", "Rename" and "Delete" (Delete turns
  into an inline "Delete folder? / No").
- No drag and drop.
- New folder and New note sit in the raised band on desktop (`AppHeader actions`) and as a matched pair under the
  "Notes" title on a phone, on the page ground. The title itself is a bare `h1` on the ground.
- The ⋮ glyph the owner means is `DotsGlyph`, private to
  [CoverCard.tsx](../../../apps/web/src/library/CoverCard.tsx) (the library tile's "More actions").

Approved rulings this brief overrides (the owner's ask of 2026-12-02 wins): the controller's ruling 1 in
`design/estate-redesign/critiques/atrium-controller.md` and the Notes list line in `wiki/design-components.md` ("Move
and Delete visible at rest"), and the band line there ("Add, or New folder and New note" in the band). The redesign
board had asked the owner exactly this ("should a note's Move and Delete stay visible at rest or sit behind a ⋮ menu,
as the tiles' do?"); this ask answers it.

## Decisions

All settled. None of them is open.

- **The root is called "Root"** wherever a folder is chosen (the Move to dialog below and the drop zone).
- **One ⋮ button per row**, at the right end, the library tile's glyph at the same 40 px (44 px on a phone), labelled
  "More actions for <name>". Its menu:
  - a note: **Move to…**, **Delete** (danger, immediate as today);
  - a folder: **New folder inside**, **Rename**, **Move to…**, **Delete** (danger; it keeps today's inline
    confirm until brief 20 replaces it with a dialog).
  The row's own select and buttons go. Move joins the menu too, so a row is its name and its ⋮, like a library tile.
- **The ⋮ glyph becomes shared**: `DotsGlyph` moves out of `CoverCard.tsx` into
  [icons.tsx](../../../apps/web/src/components/ui/icons.tsx) as `DotsIcon`, and `CoverCard` imports it. Briefs 26 and
  29 use it.
- **Move to… opens a small dialog** (`components/ui/Dialog`, with the `RadioGroup` wrapper): "Root" first, then every
  folder indented by depth, the current place checked, a folder's own subtree left out (today's `destinations` rule).
  Buttons Cancel and Move. A dialog, not a submenu, so a deep tree scrolls and it works the same on a phone, as Google
  Drive's Move does. It replaces the native select, so D61's rejection of a Base UI `Select` for this picker still
  stands; note the change on D61's line in `wiki/decisions.md`.
- **Drag a note onto a folder** with a mouse or a pen (HTML5 drag and drop: note rows are draggable, folder rows are
  drop targets and show an accent outline while a note is over them). While a note is dragged, a drop zone "Move to
  Root" appears at the top of the list card. Dropping calls the existing `useMoveNote`; dropping onto a collapsed folder
  leaves it collapsed, and a polite status line says "Moved “<note>” to <folder>." Folders are not draggable (not asked).
  On touch screens HTML5 drag does not fire reliably (Android is the owner's phone), so there the path is Move to… in
  the menu; the keyboard path is the same.
- **A header card**: the title "Notes" and the two buttons sit in one raised card at the top of the page (`paper-raised`,
  1 px `line`, `shadow-l1`, 16 px radius, the list card's 720 px width), title at the left, New folder (secondary) and
  New note (primary) at the right. On a phone the buttons wrap under the title inside the card as today's matched 48 px
  pair. The band no longer carries them. Controller's call (owner may overrule): the owner's "header (notes)" read as the
  page's title row, because the buttons are already in the band on desktop.

## Files you OWN

- `apps/web/src/notes/NotesList.tsx`, and new files beside it if the rows or the dialog are split out (for example
  `apps/web/src/notes/MoveToDialog.tsx`)
- `apps/web/src/components/ui/icons.tsx`, `apps/web/src/library/CoverCard.tsx` (the glyph's import only)
- `corpus/`: the outcome, `log.md`, the Notes list and band lines in `wiki/design-components.md`, D61's line in
  `wiki/decisions.md`

## Files you must NOT touch

- The note editor, `notes/use-notes.ts` and `notes/notes-api.ts` (the hooks are enough), the API.

## Steps

1. Before shots of Notes with two folders (one nested, one collapsed) and four notes, at 1280x800 light and 390x844
   dark, into `corpus/verify/<date>-notes-rows/`.
2. `DotsIcon`, the row menus and the Move to dialog.
3. Drag and drop with the Root drop zone and the status line.
4. The header card.
5. After shots, the same seed and sizes, plus a menu open, the dialog open and a drag in progress at 1280.
6. Update the Notes list and band lines in `wiki/design-components.md` and note the change on D61's line in
   `wiki/decisions.md`.

## Acceptance

- [ ] Rows show only the name, its details and the ⋮; the menus hold the actions listed above.
- [ ] Move to… moves a note and a folder, to a folder and to Root, with the mouse, the keyboard and at 390x844.
- [ ] With a mouse, a note dropped on a folder (open or collapsed) and on "Move to Root" lands there, and the status
      line says so.
- [ ] The header card holds the title and both buttons at 1280 and at 390; the band holds no Notes actions.
- [ ] Nothing truncates a note or folder name; 44 px targets on a phone; light, sepia and dark checked.
- [ ] `wiki/design-components.md` and D61's line describe the rows as built.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): "Root" instead of "Notes", a ⋮ menu, drag a note into a folder, the buttons in a header
  card, the folder's three buttons in a see-more menu. Moving Move into the menu too, the dialog, the drop zone, mouse
  drag with Move to… as the touch path, and reading "header" as the title row are the controller's calls.
- Asked back by the controller 2026-12-02 (owner): Move to… joins the ⋮ menu with its folder-picker dialog, replacing
  the visible native select of 2026-11-10. Answer: "Move into ⋮ (as filed)".

## Outcome

Built 2026-12-02. `DotsIcon` lives in `components/ui/icons.tsx` (the library tile imports it). `notes/RowMenu.tsx` is the
row's ⋮ menu (it owns the Move to… dialog, `notes/MoveToDialog.tsx`, a Dialog with a RadioGroup). `NotesList.tsx` holds
the HTML5 drag (note rows draggable, folder rows and a top "Move to Root" zone as targets) and the polite status line.
Brief 20's `ConfirmDialog` is not built here; a folder's Delete keeps its inline confirm until then.

Checks: `npm run check` exit 0. Walked in a headless browser: both menus, Move to… for a note and a folder (a folder's
own subtree is left out), Root, keyboard and 390x844 (44 px ⋮), drops onto an open folder, a collapsed folder (stays
collapsed) and Root with the status line. The real-mouse drag hung in the headless shell, so the drag was driven with
synthetic drag events: a real-mouse drag in a desktop browser is left for the owner to try. Shots in
`verify/2026-12-02-notes-rows/` (before: 1280 light, 390 dark; after: 1280 light, sepia, dark; 390 light, sepia, dark;
menu, dialog at 1280 and 390, a drag in progress).
