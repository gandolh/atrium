# Brief 22: The note editor has a Save button that waits for the server, a pen picker you can see, and a New page banner

**Depends on:** 21 (the toolbar, the nib picker and the sheet live in the note kit by then).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "For a note can you add a save button that immediately saves it in the library like
loads and confirms that it saved on the server? [...] Make it more obvious on how to change the pen (the dropdown icon
is very small). Also can you add the button for new page under the existing page? Like a centered text full width
banner?"

What the editor does today (line numbers from before brief 21 moved the code; find them by name):

- **Saving** is automatic: `NoteEditor` saves 900 ms after the last change (at most 5 s), on hide and on leaving,
  through `useNoteAutosave` in [use-notes.ts](../../../apps/web/src/notes/use-notes.ts). Its `save()` skips the request
  when nothing changed and throws away the server's answer. The header shows nothing while things go well and
  "Not saved — retrying" when a save fails. There is no button and no Ctrl+S (the LaTeX editor has one).
- **The pen** is `NibSlot`: the nib's icon plus a "▾" typed as text at the micro size. The nib menu opens only on a
  second click, once the pen tool is already active.
- **New pages** come from "+ Page" at the end of the page counter in the toolbar. It appends a blank page at the end.
- The toolbar's other icons are typed characters: ▄ (highlighter), ⌫ (eraser), ▢ ≣ ▦ (page backgrounds), ✕ (delete a
  text box).

Rows of `corpus/todos/unslop-the-ui.md` this brief applies (cited by their strings, since brief 21 moves the lines):
"Not saved — retrying", the nib's aria-label and title "… — choose nib", and the look row "Tool icons typed as text"
(▄ ⌫ ▢ ≣ ▦ ✕ ▾).

## Decisions

All settled. None of them is open.

- **"Saves it in the library" means saves it on the server.** Notes are not library items (D36 keeps authored work out
  of the media grid); the owner wants a save they can trigger and see confirmed.
- **A Save button in the editor's header**, beside the title, secondary look. Its states:
  - unsaved changes: "Save";
  - while the request runs: "Saving…" with a small spinner (a still icon under reduced motion);
  - after the server answers: a check and "Saved 14:32", with the full date on its title ("Saved on 2 December 2026 at
    14:32"). The time is the `updatedAt` in the server's answer, so it confirms the server stored it. On opening a note
    it shows the note's own `updatedAt`.
  Pressing it saves at once (cancelling the pending autosave timer), even when nothing changed, so the owner can always
  get a fresh confirmation: `save()` gains a `force` option and returns the saved note. Ctrl+S and Cmd+S do the same and
  keep the browser's own save dialog away. Autosave stays as it is.
- **The header on a phone**: below 821 px it wraps into two rows, the back link and the title on the first, then undo,
  redo, export and Save (at the right end) on the second, so the title never shrinks to nothing. At 821 px and up it
  stays one row.
- **Failures**: the status text becomes "Not saved, retrying" (the unslop row) in the danger colour, and the button
  reads "Save" so a press retries now. The too-large alert stays as it is.
- **The pen picker is a split control.** The left part selects the pen tool and shows the current nib's icon and its
  name ("Fountain pen"); the right part is a 16 px chevron icon in its own 44 px tall button that opens the nib menu in
  one click whether or not the pen tool is active. Picking a nib also selects the pen tool. The chevron's label and
  title are "Choose nib (Fountain pen)" (the unslop row). On a phone the name hides and the icon and chevron stay.
  Controller's call (owner may overrule): the name beside the icon, as drawing apps label their brush.
- **The typed glyphs become SVG icons** drawn the way `NibIcon` is (24 px box, 1.75 stroke): highlighter, eraser, the
  three page backgrounds, the text box's delete and the chevron. "T" for text stays a letter.
- **A New page banner under the sheet**: a full-width button at the sheet's width, 48 px tall, a dashed 1 px `line`
  edge on `paper-raised`, centred "New page" with a plus icon. It inserts a page right after the current one with the
  current page's background, then shows it, as GoodNotes does. The toolbar's "+ Page" does the same thing and becomes a
  plus icon button labelled "Add page". Controller's call (owner may overrule): after the current page, not at the end,
  because the banner sits under the page you are looking at.

## Files you OWN

- the note kit's toolbar, nib picker and sheet area in `apps/web/src/note-kit/`
- `apps/web/src/notes/NoteEditor.tsx` (the header and the save button), `apps/web/src/notes/use-notes.ts`
  (`save({ force })` and its return value)
- `corpus/todos/unslop-the-ui.md` (its rows for this brief are marked promoted; add "done" to them at closeout), `corpus/`: the outcome, `log.md`,
  `wiki/note-kit.md` if the interface changes

## Files you must NOT touch

- The notes list, the API, `lib/unsaved-stash.ts`, the colours (brief 23), page orientation (brief 24).

## Steps

1. Before shots of the editor (header, toolbar, the sheet's foot) at 1280x800 light and 390x844 dark into
   `corpus/verify/<date>-note-editor-chrome/`.
2. The Save button, `force` and Ctrl+S; check in the dev tools' network panel that a press sends one PATCH and the
   shown time is the answer's `updatedAt`. Go offline, draw, press Save: "Not saved, retrying"; back online, press:
   "Saved".
3. The split pen picker and the SVG icons.
4. The banner and the insert-after rule.
5. After shots, the same screens and sizes, plus the nib menu open at 390.

## Acceptance

- [ ] Save sends a request and then shows the server's time; with the network off it shows the failure; Ctrl+S works.
- [ ] One click on the chevron opens the nib menu from any tool; picking a nib selects the pen.
- [ ] No typed glyph is left among the toolbar's tool and background icons.
- [ ] The banner adds a page after the current one, with the same background, and shows it.
- [ ] At 360x800 and 390x844 the header and the toolbar do not overflow sideways, with "Saved 14:32" showing.
- [ ] 44 px targets on a phone; light, sepia and dark checked; reduced motion leaves the spinner still.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): a save button that confirms the server saved, a more obvious pen picker, a centred
  full-width New page banner under the page. The forced save, the time from the server, the split control with the
  nib's name, the SVG icons and inserting after the current page are the controller's calls.

## Outcome (2026-12-02)

Built as specified. `useNoteAutosave(id, openedAt)` gained `save({ force })` (returns the saved note, or null when
nothing changed and not forced), plus `saving`, `dirty` and `savedAt` (the server's `updatedAt`, the note's own on
opening). `notes/SaveButton.tsx` shows Save, Saving… with a spinner (`motion-safe:animate-spin`) or a check and the
time, with the full date on its title; Ctrl+S and Cmd+S call the same forced save and clear the pending timers. The
status text reads "Not saved, retrying". The pen is a split control (`NibSlot`): pen button with the nib's name from
821 px up, and a 16 px chevron in its own 44 px button on a phone; picking a nib also selects the pen. The glyphs are
SVG icons in `note-kit/icons.tsx`. `NewPageBanner` (exported from the kit) sits under the sheet in a column wrapper in
the host; `addPage` and the toolbar's plus icon insert after the current page with its background. The header wraps
below 821 px. Interface changes are in `wiki/note-kit.md`. Shots in `verify/2026-12-02-note-editor-chrome/`.

Walk (Chromium, scratch account): on open the button shows the note's own time; a forced save sends one PATCH and the
shown time is the server's `updatedAt`; Ctrl+S one PATCH; with PATCH aborted, Save leaves "Not saved, retrying" and a
press after reconnecting shows "Saved"; the chevron opens the menu from the eraser and picking Pencil selects it; the
banner on page 2 of 2 gave 2/3 ruled, and from page 1 gave a page after it.

Deviations:

- At 360 px, with the 12-hour time ("Saved 03:44 PM"), the Save button wraps to a third row; at 390 px it sits at the
  right end of the second row. Nothing overflows sideways.
- The five ink swatches stay 24 px (brief 23 owns the colours), so they are the one set of targets under 44 px on a phone.
- The "↓" in the export group is hidden below 821 px to make room.
- Zoomed in, the sheet's transform overlaps the banner; the banner doesn't zoom.
