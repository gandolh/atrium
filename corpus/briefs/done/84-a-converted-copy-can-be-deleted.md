# Brief 84: A converted copy can be deleted

**Depends on:** none. If brief 57 is built first, the delete gets its `meta: { handlesError: true }`, because it shows
its own error.

**Builder:** Sonnet: a button for a request that exists, in two places.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the owner's answer of that day: a way to delete a converted book whose file is gone, and no
cleanup at the start of the server. Line numbers are from that day.

## Context

A book that was converted has a copy in the other format. When that copy's file is missing, the page says "Ready to
read as EPUB", the copy doesn't open, and nothing on the page deletes it. So the book can't be converted again either.

- The API has the request. `DELETE /library/:id/convert` cancels a conversion that runs, and deletes the copy of one
  that is done (`apps/api/src/features/library/service.ts:189-198`). The page sends it for "Cancel" only
  (`apps/web/src/reader/chrome/ConvertControl.tsx:187`), and for "ready" it shows nothing but "Switch to EPUB"
  (lines 200-216).
- If the copy was read last, the book itself can't be reached. Home opens whichever of the two was read later
  (`apps/web/src/routes/read.tsx:77-81`), so every try ends at "Couldn't open", with "Try again" and "Back to library".
- That page gives a wrong reason: "The download didn't finish. The connection may have dropped."
  (`read.tsx:279`). The server did answer, with 404 and "Book file not found."
  (`apps/api/src/features/library/routes.ts:163`).

A copy that came out badly has the same need: the way to convert again is to delete the copy first
(`corpus/wiki/conversion.md`), and the page doesn't offer it.

## Decisions

All settled. None is open.

- **The popover of a finished conversion gets a second button, "Delete the EPUB"** (or "Delete the PDF"), under
  "Switch to EPUB", for "ready" and for "poor". It looks like "Cancel" of a running one: a border and `text-danger`.
- **It asks first, with `ConfirmDialog`,** as every other delete does. The place in the copy goes with it. Title:
  "Delete the converted EPUB?" Text: "The original PDF stays. Your place in the EPUB is lost. You can convert it again
  later." Button: "Delete", and "Deleting…" while it runs. An error stands in the dialog: "Couldn't delete it. Try
  again."
- **The dialog stands beside the popover, not inside it,** as it stands beside the menu in
  `apps/web/src/latex/LatexList.tsx:195`.
- **A missing file is told apart from a lost connection.** `useHydrateBook` gets the status "file-missing", for a 404
  whose error is "Book file not found.". The page then says: "Its file isn't on the server." "Try again" stays, because
  the library folder can be back a minute later.
- **For a converted copy that page also has "Delete the EPUB",** with no question: there is nothing left to read. Under
  the reason it says: "This is a converted copy. Delete it to go back to the original PDF."
- **After that delete the original opens,** in the same tab.
- **Nothing is deleted without a press.** A library folder that isn't mounted looks the same as files that are gone.

## Files you OWN

- `apps/web/src/reader/chrome/ConvertControl.tsx`, `apps/web/src/routes/read.tsx`
- `apps/web/src/lib/use-hydrate-book.ts`: the new status only (the `catch` in lines 347-352)
- `apps/web/src/lib/use-library.ts`: `useCancelConvert` (lines 143-150)
- `apps/web/e2e/converted-copy.spec.ts` (new)
- `corpus/wiki/conversion.md`: "Where it lives" and "To convert again"

## Files you must NOT touch

- `apps/api/`: the request is there, and it works without the file
- `CoverCard.tsx`, `LibraryHome.tsx`: brief 56 has them

## What to do

1. `useCancelConvert` refreshes `["library"]`, not only the one book. `read.tsx` takes the copy from the library list
   (line 60), and with the old list it would go on opening the copy that is gone.
2. The popover's button and its dialog.
3. The status, the two sentences and the button on the page. The delete waits for the refreshed list, then forgets
   which of the two was settled (`settled`, `read.tsx:70`) and goes to the original with `replace: true`. Without the
   second step the page stays on the deleted copy.

## Acceptance

- By hand, on a local server: convert a PDF, read the EPUB, move its file away. The book on Home says that the file
  isn't on the server. "Delete the EPUB" opens the PDF, which offers "Convert to EPUB" again.
- The same with the file in place, from the popover: Cancel in the dialog sends nothing, Delete leads to "Convert to
  EPUB".
- With the server away, the page says "The download didn't finish…" as today and offers no delete.
- A book that isn't converted and whose file is missing gets the new reason, and no delete.
- `reading-place.spec.ts` passes unchanged. `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-23)

Built in the commit whose subject ends in "(brief 84)". Needs the web deploy, the owner's.

- **The popover** of a finished conversion has "Delete the EPUB" (or "Delete the PDF") under "Switch to EPUB". It closes
  the popover and asks in a dialog. The focus is on "Cancel" when the dialog opens, and on the button in the bar after
  Cancel, Escape and Delete.
- **The page that can't open a book** says "Its file isn't on the server." for the server's 404 with "Book file not
  found.", and "The download didn't finish…" for everything else, as before. For a converted copy it also has "Delete
  the EPUB", in a row of its own under the other two buttons. The original opens after it, in the same tab, and Back
  leads where it led before. A delete that fails says so on the page.
- **Repaired beside the brief, in `read.tsx`:** after "Switch to EPUB" with a missing file the original stayed on the
  screen with the copy's buttons, and nothing said that the copy couldn't be opened. A book that can't be opened now shows
  that page, whatever was open before.
- **Done differently:** after the delete the page settles on the original by name, where the brief only forgets which of
  the two was open. So it opens the original also when the list couldn't be refreshed. `useCancelConvert` refreshes the
  profile's lists and the book, not the copy's own row, which is gone and would be asked for three times.
- **Touched beside the list of files:** `components/ui/Popover.tsx` passes on Base UI's close button, and
  `e2e/devices.ts` can convert a book.
- **The brief's own premise holds only in part.** With a fresh list, Home opens the original and not the half that was
  read last: the list gives a pair the later of its two times, so the copy is never newer than that
  (`listLibraryForProfile`, and `isNewer` in `read.tsx`). Home opens the copy only when its list is from before the copy
  was read. Not changed here.
- Test: `apps/web/e2e/converted-copy.spec.ts`, against a running server with Calibre. By hand on a throwaway library:
  the copy's file deleted, then the original's too, then the server stopped, which gives three different pages.
