# Brief 20: Deleting a note folder asks first, says how many notes go with it, and deletes what's inside

**Depends on:** 19 (the folder's Delete lives in its ⋮ menu).

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Delete folder should ask for confirmation in a modal and say how many files will be
deleted. If none, just delete the folder."

What the code does today, which differs from what the owner expects:

- The folder row's Delete turns into an inline "Delete folder? / No" in
  [NotesList.tsx](../../../apps/web/src/notes/NotesList.tsx). No modal, no count.
- **Nothing inside is deleted.** `deleteNoteFolder` in
  [folders-store.ts](../../../apps/api/src/features/notes/folders-store.ts) moves the folder's subfolders and notes up
  to its parent, then deletes the empty folder. The glossary says so too: `wiki/glossary-authoring.md`, "Note folder":
  "deleting one lifts its contents to the parent rather than removing them".
- In the [baseline migration](../../../apps/api/src/db/migrations/20260830000000-baseline.ts),
  `note_folders.parent_id` has no `ON DELETE` action, and `notes.folder_id` is `ON DELETE SET NULL`. So deleting a
  folder before its notes does not fail: it silently moves those notes to the root. The notes must be deleted first.

## Decisions

All settled. None of them is open.

- **Deleting a folder deletes everything inside it**: the folder, every folder under it, and every note in them. The
  owner's sentence ("how many files will be deleted") describes that, and it is what Finder, Google Drive and Apple
  Notes do. This overrides the glossary's lift rule; the "Note folder" entry changes in the same commit. Controller's
  call (owner may overrule): the alternative was to keep the lift and have the modal say "5 notes will move to
  <parent>".
- **The API does it in one transaction** in `DELETE /note-folders/:id`: collect the subtree's ids (a recursive query,
  scoped to the profile), delete the notes in it first (otherwise `ON DELETE SET NULL` would drop them at the root),
  then the folders. The response stays `204` and `404`. Another
  profile's rows are never touched.
- **No modal when nothing would be lost**: if the subtree holds no note, the folder (and any empty folders under it) is
  deleted at once, as the owner asked.
- **Otherwise a modal**, a small generic `ConfirmDialog` built on the `components/ui/Dialog` wrapper (title, body,
  confirm label, danger, pending), which brief 26 reuses for deleting a LaTeX project. Like the delete-profile confirm
  it closes on an outside tap and refuses to close while the request runs: title "Delete “<folder>”?", body "This deletes 5 notes and 2 folders
  inside it. It can't be undone." (singulars handled; the folder clause only when there are subfolders), buttons Cancel
  (focused first) and Delete (danger). The counts come from the tree the list already builds (`noteCount` is recursive;
  count the subfolders the same way).
- **An open editor on a deleted note** (another tab) keeps today's behaviour: its next save fails and says so. The
  unsaved-note stash needs no change.

## Files you OWN

- `apps/api/src/features/notes/folders-store.ts` (and `service.ts` if the call changes), a new API test file such as
  `apps/api/test/note-folder-delete.test.ts`
- `apps/web/src/notes/NotesList.tsx` (the folder's Delete), a new `apps/web/src/components/ConfirmDialog.tsx`
- `corpus/`: the outcome, `log.md`, the "Note folder" entry in `wiki/glossary-authoring.md`

## Files you must NOT touch

- The note editor, the routes' schemas, the profile delete and reassign path.

## Steps

1. The cascade in the store, with tests: a folder with notes and a nested folder with notes is gone with all of them,
   and none of those notes turns up at the root;
   notes outside the subtree and another profile's folder of the same shape survive; an empty folder with an empty
   subfolder goes; a missing id is a 404.
2. The modal and the no-modal path in the web app.
3. In the dev app: delete an empty folder (no modal), a folder with one note (singular wording), and a nested folder
   with several notes (the counts match what disappears). Shots of the modal at 1280x800 light and 390x844 dark into
   `corpus/verify/<date>-folder-delete/`.
4. Rewrite the "Note folder" entry in `wiki/glossary-authoring.md` for the new behaviour.

## Acceptance

- [ ] The new API tests pass, including the other-profile and outside-the-subtree cases.
- [ ] The modal's counts equal the notes and folders that disappear; Cancel changes nothing.
- [ ] A folder with no note inside is deleted without a modal.
- [ ] The glossary entry describes the new behaviour.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout (the API changes).
- Know before deploying: from then on, deleting a folder deletes its notes. Today's lift no longer happens.

## Owner decisions

- Asked 2026-12-02 (owner): a confirm modal with the number of files deleted, no modal when there are none. Making a
  folder delete remove its contents (today it lifts them to the parent), the wording and the focus on Cancel are the
  controller's calls.

## Outcome

Built 2026-12-02. `deleteNoteFolder` in `folders-store.ts` collects the folder's subtree from the profile's folders,
then in one transaction deletes the notes in it first and the folders after, every query keyed on `profile_id`; the
route still answers 204 and 404. `apps/api/test/note-folder-delete.test.ts` covers the subtree, nothing landing at the
root, notes outside it, another profile's same-shaped folder (404, untouched), an empty pair and a missing id. The web
app has `components/ConfirmDialog.tsx` (props: `open`, `title`, children as the body, `confirmLabel`, `danger`,
`pending`, `pendingLabel`, `error`, `finalFocus`, `onConfirm`, `onCancel`; Cancel takes focus first; it won't close
while `pending`). A folder with no note inside is deleted at once; otherwise the modal reads "This deletes 5 notes and 2
folders inside it. It can't be undone." (folder clause only when there are subfolders; singulars handled).

Checks: `npm run check` exit 0. Walked in a headless browser: an empty folder (no modal), one note (singular), a nested
folder (5 notes, 2 folders; all of them gone, nothing at the root), Cancel changes nothing. Shots in
`verify/2026-12-02-folder-delete/` (modal at 1280 light, 390 dark; the one-note modal; the list before).

