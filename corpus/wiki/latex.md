---
summary: The /latex destination — projects, the compile job, publishing into the library as versioned documents, the order a save and a delete work in and what a failure leaves (2026-12-25), where the sandbox actually lives now that the engine is pure, the worker thread the engine is hosted on, and the editor's panes and its own PDF preview viewer.
updated: 2026-12-26
---

# LaTeX in Atrium

`/latex` is the third **authored** destination, after Notes. You write a
multi-file project, compile it with **our own engine** (D38,
[typeset.md](typeset.md)), preview the PDF beside the source, and **publish** it
into the library as a document that accumulates versions. Built by the LaTeX editor (2026-08-27);
the decisions are **D37** (drafts, publishing, versions) and **D38** (engine).

## Draft and published document are different things

A **draft** is the live project. It lives only in `/latex`, is **per-profile**,
and is **never** shown in the media gallery. **Publishing** compiles it, refuses
a failing document, and produces **one** library entry that accumulates
**versions** — pressing publish ten times gives ten versions on one card, never
ten cards. Each version stores its PDF **and a zip of the whole project**, so a
version can actually be rebuilt; a version that cannot be rebuilt is not a
version.
Deleting its profile moves it to the default profile, as it does notes (2026-12-24); its folder stays.

Deleting the last version removes the entry — an entry with no versions has nothing to show. Deleting the
**draft** leaves published documents untouched: publishing is the act of making
something independent. That asymmetry is the schema's, not the code's —
`latex_projects.published_book_id` is `ON DELETE SET NULL` while
`document_versions.book_id` is `ON DELETE CASCADE`.

A **new version starts at page 0**. `reading_progress.version_id` records which
version a saved locator was measured in, and a locator is only ever applied to
its own version — page 40 of v3 is not page 40 of v4.

## A save is whole or not there

`publishProject` and `deleteVersion` are in `features/latex/publish.service.ts`, their routes and the versions list in
`publish.routes.ts` beside it (2026-12-26), their transactions in `db/publish-store.ts` (2026-12-25).

- **A save writes its files first, then every row in one transaction.** The version's PDF and archive, the library
  file, then the book and the project's link to it (a first save), the version, the book's title and size, and the end
  of the places in the version before. The transaction returns what the answer needs. The cover comes last, and one
  that fails is only logged.
- **A step that fails up to the commit takes the files back,** each removal on its own: the version's two files, and
  the library file, which goes on a first save and is written back from the version before on a later one. What can't
  be taken back is logged at `error` with its path. The caller gets the first error. "Raced" (another save linked the
  project first) goes the same way.
- **Deleting one of several versions takes its row and the places in it in one transaction,** then its files. A file
  that can't be removed is logged at `warn` with its path and stays, and the version is deleted all the same: no row
  names the file. The library file then follows the newest version that is left.
- **Deleting the only version is deleting the book** (`deleteBookWithArtifacts`) and nothing else. Whether it is the
  only one is counted inside the transaction, so two deletes at the same moment can't leave a book with no version,
  and the same one deleted twice doesn't take the book.
- **Nothing sweeps left-over files.** The log lines are the only trace of one.

## Where the sandbox lives now

The engine is a pure function with no I/O, so **it** cannot be escaped. What
this brief adds is the part that *does* touch disk: uploads, project trees,
published artifacts. So path confinement is the whole of the remaining attack
surface, and it lives in one module.

`latex-paths.ts` turns an untrusted client string into a path under a project,
or refuses. It rejects absolutes (POSIX and Windows), `..` traversal including
after normalisation, symlinks resolving outside the project, **dangling**
symlinks, NUL bytes and over-long paths — resolving **component by component**,
because whole-path `realpath` cannot tell "not created yet" from "a link
pointing out of the project", and a naive implementation writes straight through
the second one. Rejection is a **result value, not a throw**, so a forgotten
`try` cannot turn a bad path into a 500.

It decodes nothing: Fastify has already decoded once, and decoding again would
manufacture the traversal it is meant to prevent (`%252e%252e%252f` → `../`).

`paths.ts` is the separate, trusted half — a total pure function of
server-generated ids, and the **only** definition of where anything lives (D39).
Nothing stores a path; everything derives one.

## The compile job

One compile at a time **per account**, not per profile — under D35 a per-profile
limit would be no limit at all. A second is **refused**, never queued.

Two guards, deliberately layered: the engine's **deterministic step budget** is
the real one (reproducible where a timer is not), and `LATEX_TIMEOUT_MS` is an
outer wall-clock backstop. A stop from either is reported as `stopped`, never as
`budget-exceeded` — the codes mean different things and conflating them tells a
writer to simplify a document that was never too complex.

**The engine runs on a `worker_thread`** (2026-08-28). `compile()` is still a
synchronous function — that is its contract and it did not change — but it no
longer runs on the API's thread: `latex-compile.ts` spawns
[`latex-worker.ts`](../../apps/api/src/features/latex/latex-worker.ts) per compile and awaits
its result, so the process keeps reading requests throughout. Measured on a
**10.4 s** compile: the spawning thread logged **514 heartbeats, worst extra gap
1 ms**.

**Worker-per-compile, not a reused worker**, and that is the whole point. A
reused worker cannot be `terminate()`d without destroying the next compile's
host, so cancelling it would have to be cooperative — which is exactly what
cannot work against a synchronous engine that never yields. A fresh worker can
simply be terminated, so **cancel is real**: `DELETE` on a running compile stops
it mid-engine rather than waiting out `LATEX_TIMEOUT_MS`.

**`latex-worker.ts` must keep zero relative imports into `apps/api`.** It may be
loaded by plain Node type-stripping rather than tsx, where this package's
`.js`-suffixed specifiers do not resolve — dev would break while `dist/` worked.
Pass values through `LatexWorkerRequest` instead.

**A cancel is never offered where it cannot be taken.** A sibling profile's
project 404s at the cancel route, so `busyMessage` makes no offer there; and the
409 for a slot held only in-process omits `runningProjectId`, because that id
would address a deleted project.

## The seams that bit

The LaTeX editor (2026-08-27) was ten chunks, and — for the fifth build running — **every serious
defect spanned files owned by different chunks, and none tripped the gates**:

- the compile preview mounts a second `PdfReader` against the **shared reader
  store**, so scrolling it overwrote the last-read book's saved position (since
  2026-12-02 the preview has its own viewer and never touches that store);
- the editor's file-text cache never went stale and writes never
  updated it, so switching files and back reverted a saved edit;
- `flush()` was fire-and-forget, so compile and publish could run against the
  previous autosave — and for publish those stale bytes become a version;
- publish read `published_book_id` from a row snapshot taken **before** the
  compile, so two racing publishes could each create a card.

Budget the scoped review accordingly on anything this size.

## Saving a file

What a save names, what happens when a file was changed on another device, and the unsaved copies in the browser are in
[latex-saving.md](latex-saving.md).

## Downloads

A draft can be saved to the computer (2026-11-30): `GET /latex/:id/source.zip` is `zipProjectTree`, the same files a
published version carries, and `GET /latex/:id/pdf?download=1` is the last good compile. Both are named from the title
and keep the profile check of every draft route. The editor's header carries them in one **Export** menu (a filled
`BUTTON` with a chevron, `ExportMenu.tsx`): Download source (.zip), Download PDF, then Save to gallery…, which opens
`PublishDialog` (controlled by `open`/`onOpenChange`; the UI says "Save to gallery", the code says publish). Each list
row carries its own ⋮ menu; the PDF item is disabled until a compile has succeeded.

**Auto compile** (2026-12-02): the Compile button is a split button (`CompileButton.tsx`). The main part reads Compile,
then Recompile once a PDF exists, and Cancel while one runs; a 44 px chevron (`Compile options`) opens an Auto compile
menu with On and Off radio items. The choice lives in `localStorage` (`atrium.latex.autoCompile`), per browser, Off by
default. When On, a source edit that stays idle for 2 s, once saved, compiles. If a compile is already running in the
editor, one follow-up starts when it ends and never more than one waits, so the editor never causes its own 409. A 409
from another tab is retried once after 5 s with no error shown. A failed compile leaves it On, and only source edits
trigger it. Ctrl/Cmd+Enter still compiles by hand.

## The file tree

Every file row ends in an always-visible ⋮ (36 px, 44 px under 820 px wide): Make main file (only a text file that
is not already main), Rename (inline path field, as before) and Delete (danger, confirmed in `ConfirmDialog`). The
open file is marked by its raised fill, bold name and `aria-current`; the accent stripe went (2026-12-02).

## Storage

Five roots, all env-overridable and all gitignored — see
[architecture.md](architecture.md). Two are new here:
`LATEX_PROJECTS_DIR` (one directory per project) and `DOCUMENT_VERSIONS_DIR`
(per-version PDF and zip). The newest version's PDF **also** exists at the
derived library path, so `GET /library/:id/file` needs no special case; that
duplication is the price of not branching the one derivation D39 unified.

See [decisions.md](decisions.md) D37/D38/D39, [typeset.md](typeset.md) for the
engine, and [glossary-authoring.md](glossary-authoring.md) for **LaTeX
project**, **Draft**, **Published document** and **Version**.

## The editor's panes

On 2026-12-02 the source sits on `--paper-raised` (white in Light, the raised surface in Dark and Sepia), in the pane
and in the CodeMirror theme's editor and gutter. From 768 px a separator (`latex/SplitHandle.tsx`) sits between the
source and the preview: drag with pointer capture, Left/Right move 5 percent, Home/End go to 25 and 75, a double click
returns to 50. The share lives in `localStorage` (`atrium.latex.split`) and the panes read it through the `--split`
custom property. Phones keep the Files, Source and Preview tabs. The header's save state reads "Saved 2 Dec, 14:32"
from the open file's `updatedAt` (the write's answer replaces the list entry), with the year when it is not the
current one.

## The preview

Since 2026-12-02 the preview is its own viewer,
[`latex/LatexPdfView.tsx`](../../apps/web/src/latex/LatexPdfView.tsx) on react-pdf, not the library's `PdfReader`. It
never touches the reader store, so a book's progress, position and zoom don't move while you use it. The viewer has no
contents panel and no in-PDF search; the browser's find reaches the text layer of the pages on screen. The pages
scroll in one column. Fit width is the scroller's width less 16 px each side, and zoom is a multiple of it, 50 to 300
percent. Each page keeps a fixed slot (the first page's aspect until its own is known), and only the pages in view and
two on each side render. While a recompile loads, the old slots stay, and after it the view returns to the same page.
Zoom, a split drag and a return to a hidden phone tab do the same. Dark inverts the pages, as the reader does.

[`LatexPreviewPane.tsx`](../../apps/web/src/latex/LatexPreviewPane.tsx) holds the zoom and draws the header card above
it: `paper-raised` with a 1 px `line` edge, always shown, also with no PDF. It carries "Preview", "Page N of M", zoom out,
the percent, zoom in and Fit width. The row wraps right-aligned in a narrow pane. At its right end sits
[`LatexNotifications.tsx`](../../apps/web/src/latex/LatexNotifications.tsx): a bell with a count badge (danger fill
for errors, neutral for warnings only, none when clean) that opens a popover holding
[`DiagnosticsList.tsx`](../../apps/web/src/latex/DiagnosticsList.tsx) (status, errors, warnings, raw log). It opens by
itself only when a compile you asked for fails (button or Ctrl/Cmd+Enter), never for an auto compile. The save-to-gallery
dialog renders the same list. Nothing sits under the pages.
