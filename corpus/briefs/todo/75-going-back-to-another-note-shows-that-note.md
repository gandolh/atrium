# Brief 75: Going back to another note shows that note

**Depends on:** none. Briefs 58 and 66 change the same editor.

**Builder:** Sonnet: one property.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by brief 55, which built the checked model of a note. This one came from reading the code beside it,
and was seen in a browser the same day. Line numbers are from that day.

## Context

You open note A, go back to the list, open note B, then hold the Back button and pick A. The page shows B's title and
B's pages under A's address. One stroke later, B's text is saved over A on the server, and A's text is gone.

`apps/web/src/routes/notes.tsx:10` draws `<NoteEditor id={note} />` without a `key`. When the address goes from one
note straight to another, React keeps the same editor and gives it a new `id`. The editor takes its text only once
(`apps/web/src/notes/NoteEditor.tsx`, `seeded`), so B's text stays on the screen, and the next save goes to the new
`id`.

## Decisions

All settled. None is open.

- **`<NoteEditor key={note} id={note} />`.** An editor belongs to one note. The one that goes away saves its own text
  on the way out, as it does today when you press "← Notes".

## Files you OWN

- `apps/web/src/routes/notes.tsx`
- `apps/web/e2e/notes.replay.spec.ts`, the test "going back from one note straight to another shows the other one"

## Files you must NOT touch

- `apps/web/src/notes/`

## What to do

1. Run the test. It ends at `test.fail()`, so it passes while the bug is there.
2. Add the `key`. The test turns red. Remove its `test.fail()`.
3. Add two lines to it: a stroke drawn after going back is in note A on the server, and note B is as it was.

## Acceptance

- The test passes without `test.fail()`, and fails when the `key` is taken out.
- `npm run check` exits 0. Deploy step: web only, the owner's.
