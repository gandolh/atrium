---
title: Unslop Atrium's UI text and look
created: 2026-12-01
status: promoted
---

Promoted to [brief 37](../briefs/done/37-unslop-the-ui-text-and-look.md) on 2026-12-11.

The findings and the reasons are in [the wiki page](../wiki/ai-tells.md). This todo waits for the owner's go on it and
on its owner calls. No brief is filed yet. Quoted strings keep the source's apostrophes: straight in code strings,
`&rsquo;` where the JSX has it. Paths are from the repo root. A word row's proposal keeps every fact in today's
text. A line the approved design draws is marked "drawn": only its mechanical tell changes.

On 2026-12-02 the owner's asks for the note editor and the LaTeX editor touched ten of these rows. Each now ends
with "Promoted: brief N": that brief applies it, so a later unslop pass skips it. The other rows still wait for
the owner's go.

## The words

### Library home and the dropzone

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/library/LibraryHome.tsx:285` | `as a cover — or import a free classic` (drawn with a comma) | `as a cover, or import a free classic` | 13 |
| `apps/web/src/library/LibraryHome.tsx:226` | `Is the API running? Please try again.` (one file failed) | `Is the API running? Try again.` | 23 |
| `apps/web/src/library/LibraryHome.tsx:227` | `Is the API running? Please try again.` (several files failed) | `Is the API running? Try again.` | 23 |
| `apps/web/src/library/LibraryHome.tsx:300` | `Browse Gutenberg` (the empty library's button; drawn as "Browse catalogs"; the sentence above it, line 285, still names Project Gutenberg) | `Browse catalogs` | 11 |
| `apps/web/src/library/UploadZone.tsx:32` | `Unsupported file type. Please upload a book (PDF/EPUB)` | `Unsupported file type. Upload a book (PDF/EPUB)` | 23 |
| `apps/web/src/library/UploadZone.tsx:209` | `"Add to Library"` (drawn; the section's own aria-label at line 184 is "Add to library") | `"Add to library"` | 17 |
| `apps/web/src/library/OfflineBanner.tsx:8` | `You&rsquo;re offline — showing only the books you&rsquo;ve downloaded.` | `You&rsquo;re offline. Showing only the books you&rsquo;ve downloaded.` | 13 |
| `apps/web/src/library/OfflineToggle.tsx:41` | `Downloaded for offline reading — tap to remove` | `Downloaded for offline reading. Tap to remove` | 13 |
| `apps/web/src/library/OfflineToggle.tsx:56` | `Offline download failed — requires connection` | `Offline download failed. Requires connection` | 13 |
| `apps/web/src/library/OfflineToggle.tsx:58` | `Download failed — tap to retry` and `Download failed — requires connection` | `Download failed. Tap to retry` and `Download failed. Requires connection` | 13 |
| `apps/web/src/library/OfflineToggle.tsx:72` | `Save for offline reading — requires connection` | `Save for offline reading. Requires connection` | 13 |

### Reader and conversion

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/reader/chrome/ConvertControl.tsx:42` | `converted {labelFor(book.format)} — the original` | `converted {labelFor(book.format)}. The original` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:102` | `Conversion failed — retry` | `Conversion failed. Retry` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:161` | `reads better on a phone — no pinch-zoom, no side-scroll.` | `reads better on a phone. No pinch-zoom, no side-scroll.` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:183` | `this can take a while — Calibre works through it` | `this can take a while. Calibre works through it` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:196` | `Couldn't cancel — try again.` | `Couldn't cancel. Try again.` | 13 |
| `apps/web/src/reader/chrome/ConvertControl.tsx:206` | `This looks scanned — expect little or no text in the` | `This looks scanned. Expect little or no text in the` | 13 |
| `apps/web/src/reader/chrome/SearchPanel.tsx:117` | `Search the whole book — results are grouped by chapter.` | `Search the whole book. Results are grouped by chapter.` | 13 |
| `apps/web/src/routes/read.tsx:148` | `Couldn't load the reader — the app may have updated.` | `Couldn't load the reader. The app may have updated.` | 13 |
| `apps/web/src/routes/read.tsx:197` | `Couldn't load the player — the app may have updated.` | `Couldn't load the player. The app may have updated.` | 13 |
| `apps/web/src/routes/read.tsx:217` | `anymore — it may have been removed.` | `anymore. It may have been removed.` | 13 |
| `apps/web/src/routes/read.tsx:218` | `Your books are saved though — reopen one from your library.` | `Your books are saved though. Reopen one from your library.` | 13 |
| `apps/web/src/routes/read.tsx:278` | `The download didn't finish — the connection may have dropped.` (drawn with a curly apostrophe in "didn’t") | `The download didn't finish. The connection may have dropped.` | 13 |

### Notes

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/notes/NotesList.tsx:121` | `write — with a pen, highlighter, and text.` (drawn) | `write, with a pen, highlighter, and text.` | 13 |
| `apps/web/src/notes/NoteEditor.tsx:506` | `Not saved — retrying` | `Not saved, retrying` | 13. Promoted: brief 22, done 2026-12-02 |
| `apps/web/src/notes/NoteEditor.tsx:1000` | ``${NOTE_TOOL_LABELS[nib]} — choose nib`` (the aria-label) | ``Choose nib (${NOTE_TOOL_LABELS[nib]})`` | 13. Promoted: brief 22, done 2026-12-02 |
| `apps/web/src/notes/NoteEditor.tsx:1001` | ``${NOTE_TOOL_LABELS[nib]} — choose nib`` (the title) | ``Choose nib (${NOTE_TOOL_LABELS[nib]})`` | 13. Promoted: brief 22, done 2026-12-02 |

### LaTeX

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/latex/LatexList.tsx:75` | `to start writing — a draft that lives only here until you publish it.` | `to start writing. A draft lives only here until you publish it.` | 13. Promoted: brief 29, done |
| `apps/web/src/latex/PublishDialog.tsx:91` | `existing library entry — it will not create a second card.` | `existing library entry. It will not create a second card.` | 13. Promoted: brief 29, done |
| `apps/web/src/latex/PublishDialog.tsx:127` | `Nothing was published — try` (the sentence ends "again." on line 128) | `Nothing was published. Try` | 13. Promoted: brief 29, done |
| `apps/web/src/latex/latex-api.ts:181` | `Not found — it may have been deleted or renamed.` | `Not found. It may have been deleted or renamed.` | 13 |
| `apps/web/src/latex/latex-api.ts:183` | `Too large — this project has hit its size limit.` | `Too large. This project has hit its size limit.` | 13 |
| `apps/web/src/latex/latex-api.ts:157` | `fallback = "Something went wrong."` | `fallback = "Something went wrong. Try again."` (the same fallback `auth/messages.ts:24` already words so; `latex/LatexEditor.tsx:437` calls the function with no fallback, so this text does reach the screen) | 27 |
| `apps/web/src/latex/DiagnosticsPanel.tsx:41` | `Compiled successfully.` | `Compiled.` (the other branch says what was found, this one says nothing was) | 23. Promoted: brief 31, done |

### Manifest and server text

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/vite.config.ts:79` | `description: "Your personal library of books, music, and video — open and enjoy anywhere."` (the install prompt's text; index.html has no meta description) | `description: "Your personal library of books, music, and video, open anywhere."` | 13, 27 |
| `apps/api/src/features/library/convert.service.ts:159` | `Only one conversion runs at a time — try again in a moment.` (reaches the reader through messageFor in ConvertControl.tsx; the pass then needs the API deploy) | `Only one conversion runs at a time. Try again in a moment.` | 13 |

### Profiles

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/profiles/ManageProfiles.tsx:174` | `Default — can&rsquo;t be deleted` | `Default. Can&rsquo;t be deleted` | 13 |
| `apps/web/src/profiles/profile-errors.ts:34` | `can't be deleted — rename or recolour it instead.` | `can't be deleted. Rename or recolour it instead.` | 13 |
| `apps/web/src/profiles/profile-errors.ts:36` | `Names must be 1–24 characters.` | `Names must be 1 to 24 characters.` (three characters longer: the en dash is the tell and a range has no shorter plain form) | 13 |

### Jukebox

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `apps/web/src/jukebox/PlaylistPanel.tsx:147` | `Delete from atrium for everyone?` | `Delete from Atrium for everyone?` | 11 |
| `apps/web/src/jukebox/use-jukebox.ts:65` | `Couldn't reach atrium. Try again.` | `Couldn't reach Atrium. Try again.` | 11 |

## The look

The detector found two hits. The rest are read by hand. A drawn screen's look is never a Change here, so each row is
for a screen the board did not draw or for code that drifted from what it drew.

### LaTeX editor, Jukebox and Notes editor (not drawn)

| File and line | Today | Fix | Rule |
|---|---|---|---|
| `apps/web/src/latex/DiagnosticsPanel.tsx:115` | `rounded-card border-l-2` stripe, coloured danger on line 116 for an error row | Drop the stripe; the error's message is already `text-ink` against `text-ink-variant`, so set it `text-danger` instead | Detector `side-tab` (hit). Promoted: brief 31, done |
| `apps/web/src/latex/LatexFileTree.tsx:223` | `border-l-2` stripe, coloured accent on line 224 for the open file | Drop the stripe; the row already has `bg-paper-raised`, `font-semibold` and `aria-current` | Side-tab family (the detector missed it). Promoted: brief 29, done |
| `apps/web/src/jukebox/PlaylistPanel.tsx:125` | `border-l-2` stripe, coloured accent on line 126 for the current track | Drop the stripe; the title already turns `text-accent` and the row has `aria-current` | Side-tab family (the detector missed it) |
| `apps/web/src/notes/NoteEditor.tsx:1089` | Tool icons typed as text: `glyph: "▄"` (also ⌫ on 1090, ▢ ≣ ▦ on 1095 to 1097, ✕ on 920, ▾ on 1009) | Draw them with the SVG icons the same file uses for the nibs | Characters used as icons. Promoted: brief 22, done 2026-12-02 |
| `apps/web/src/jukebox/PlaylistPanel.tsx:49` | `"+ Add songs"` with the plus typed into the label | Use the plus icon beside the word, as the drawn `Add` button does | Characters used as icons |

### Drift from what the board drew

| File and line | Today | Fix | Rule |
|---|---|---|---|
| `apps/web/src/library/UploadZone.tsx:204` | `grid h-14 w-14 place-items-center rounded-card bg-paper-container` around the upload glyph, over the heading (the same at line 153) | Drop the tile and draw the bare accent glyph, as the drawn dropzone does | Icon tile stacked over a heading |
| `apps/web/src/library/LibraryHome.tsx:360` | `motion-safe:animate-pulse` on each skeleton block (361, 362 the same) | Remove the pulse; the board drew "a still skeleton, no shimmer" | Gratuitous motion |
| `apps/web/src/notes/NotesList.tsx:100` | `motion-safe:animate-pulse` on the loading rows (102, 103 the same) | Remove the pulse; the board drew "still rows" | Gratuitous motion |
| `apps/web/src/latex/LatexList.tsx:50` | `motion-safe:animate-pulse` on the loading rows (52, 53 the same) | Remove the pulse, as for Notes | Gratuitous motion |
| `apps/web/src/routes/discover.tsx:255` | `motion-safe:animate-pulse` on the result skeleton (256 the same) | Remove the pulse, as for the library | Gratuitous motion |
| `apps/web/src/jukebox/JukeboxPage.tsx:97` | `motion-safe:animate-pulse` on the loading block | Remove the pulse | Gratuitous motion |

The manifest colours (`apps/web/vite.config.ts:84-85`, `#eeeae2`) were fixed on 2026-12-01 outside this pass, as a
follow-up to brief 15, and ship with its deploy.
