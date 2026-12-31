# Log

## [2026-08-30] done | Brief 52 — `apps/api` restructured into modules; data layer moved to Knex

Owner-requested, both halves in one pass. **Layering:** 18 flat files became
`src/modules/{auth,profiles,library,catalog,notes,latex}/`, each
controller (HTTP) / service (rules) / model (SQL), plus `src/database/`,
`src/common/`, and `app.ts` split from `index.ts`. The 2,210-line `db.ts` is
gone. **Knex:** all 63 data functions are async, the schema and migrations moved
into one idempotent baseline migration run before `listen` instead of at module
import, and both seed scripts now migrate first. Driver is still
`better-sqlite3`; pool pinned to one connection.

**D24's synchronous-API clause is revised → D47**, raised as a conflict before
any code was written and chosen by the owner with the blast radius and the
missing test suite both on the table.

The async move exposed **three real bugs** that had held only because two
statements could not be interleaved: the conversion single-flight (fixed with an
atomic `claimConvertSlot` UPDATE), the compile single-flight (fixed with an
await-free claim region), and `cancelAndSettleLatexCompile` returning
immediately on a null `job.done` while reporting that it had waited — which
would have orphaned a build tree on every delete-mid-compile. One window was
accepted and documented rather than closed.

Verified against a **copy** of the live DB with all five storage roots
redirected (D39): row counts preserved, `note_folders` + `notes.folder_id`
added, no FK violations, re-run is a no-op; 128 live requests over every route
group; 6 concurrent compiles → 1×202 + 5×409; 6 concurrent converts → 1×202 +
5×409 and exactly one `running` row; clean SIGTERM; no unhandled rejections.
Typecheck + build green, 647/647 tests pass. Real `library.db` untouched.

**`apps/api` still has no automated tests** — the largest remaining gap, and now
much cheaper to close. See
briefs/done/52-api-modular-layering-knex.md.
**Uncommitted — owner controls git.**


## [2026-08-30] build | Briefs 45–51 shipped — the backlog is empty again

One orchestrated run on branch `briefs-45-51`, four waves, a verify gate between
each. Seven briefs, eight commits, 647 tests green throughout.
`45‖46‖47‖48 → 49 → 50 → 51`.

**Three briefs were wrong about the code, and the builds corrected them.** That is
the headline, because all three were *my* specs and each error would have shipped
a plausible-looking defect.

- **Brief 48's premise:** the spec said `listBooks` returns every row. It filters
  conversions (`NOT_CONVERTED`). A keep-set built from it would have **deleted a
  live cover**, because a converted book and its source share one thumbnail. The
  build proved the keep-set complete a different way — `startConvert` refuses a
  source with `converted_from` set, so no conversion chain can exist — and kept
  the `coverOwnerId` mapping so it stays correct if that query changes.
- **Brief 47's framing:** the spec said an oversized label sets its numbers *into
  the text*. It does not: the engine right-aligns labels into a declared-width
  `hpack`, so an oversized label bleeds **leftward past the margin** and the gap to
  the entry stays `labelSep` invariantly. The test asserts the observable defect.
- **Brief 51 met a fork nobody had specified.** `.catch("pen")` is **lossy on
  write-back** — `notes-api.ts` parses through `noteSchema` on every fetch and the
  editor autosaves from the parsed value, so a stale bundle that opens and touches
  a fountain-pen note destroys the style. Surfaced to the owner, who chose it
  anyway over the preserving alternative. Recorded as **D45**, cost and all.

**The integration bug that would have shipped.** Brief 49 duplicated the stroke
outline logic server-side for PDF export. Brief 51 then added two nibs. Adding
them in the editor alone would have made export render fountain-pen and pencil as
**plain pen — silently, no diagnostic**: this project's recurring failure shape.
Caught at dispatch, not at review; the nib table now lives in `packages/shared`
and both consume it. Confirmed in the emitted PDF by fill-op and alpha-state
counts, not by eye.

**An owner override, recorded rather than smoothed over (D46).** Brief 48's reaper
runs as a **startup sweep**, chosen against a recommended on-demand route on the
ground that it deletes files on a boot nobody intended — the exact shape of the
2026-08-29 incident. The guards are consequently load-bearing and the decision
entry says so, so nobody optimises them away later.

**The storage-root guard earned itself twice.** Every agent ran behind a script
that asserts all five roots resolve inside a scratch base and refuses to `exec`
otherwise — inline, never sourced from a file. It refused once for real (a
chmod'd directory), and the session scratchpad was wiped again by a quota
interruption, which is the precise failure that booted the API against the real
library on 2026-08-29. **The real library is untouched: 7 thumbnails, 2 notes,
no `note_folders` table, no `folder_id` column** — verified by the controller
directly, not taken on an agent's word. Brief 50 migrated only a *copy*.

**Model routing.** Six chunks senior (opus), one junior (sonnet). Honest for this
backlog — two briefs delete or migrate persisted data, two touch concurrency, one
adds a route with an auth surface. Brief 47 went junior despite being typesetting
geometry because the byte-identical golden gate is a hard objective net and the
reference pattern (`table.ts measureColumns`) already existed in-repo. It came
back clean.

**Brief 51 was gated on the owner, correctly.** Its first acceptance criterion was
a design pick, so a design pass built a live four-nib comparison with real
perfect-freehand ink instead of guessing. It returned a negative result worth
keeping: a broad-edge calligraphic nib is **inexpressible** on perfect-freehand,
whose per-point radius is a scalar and whose outline is therefore always
isotropic.

**Carried forward, not fixed here.** Brief 46's replay only fires from
`startLatexCompile`, so the cancel route at `latex-routes.ts:1339` can still read a
stale `running` row. Brief 45 made `DELETE /profiles/:id` ~340 ms when a compile is
running, up from ~3 ms, and nothing in `apps/web` was checked against that. Brief
51's **browser pass never ran** — the build was cut off at exactly those checks.
Note text exports in Helvetica, not Archivo. `apps/api` still has **no test
harness**; every brief above was verified by demonstration, which is why the
outcome notes carry transcripts rather than assertions.

New decisions: **D44** (note export is server-side), **D45** (unknown ink tool
reads as `pen`, lossily), **D46** (orphan thumbnails reaped on startup). New
glossary terms: **nib**, **note folder**.

## [2026-08-29] corpus | `todos/` merged into `briefs/todo/` — one work queue, five new briefs

Owner's call, immediately after the housekeeping below: collapse the two-stage
`todos/` → `briefs/todo/` lifecycle into a single queue. `corpus/todos/` is gone.

**What the two directories actually were.** Not duplicates — `todos/` was prose
capture (pre-spec) and `briefs/todo/` numbered, ready-to-build specs, which is
the corpus-flow lifecycle. Merging is a real trade: **there is no longer a
half-formed capture stage**, so every idea must arrive with a Scope, a
Files-you-OWN list and Acceptance criteria. `CLAUDE.md` now says so explicitly,
including a "do not recreate `todos/`" line — the corpus-flow skill bootstraps
that directory on sight, and without the note the next session would restore it.

**Nine deleted as pure trail.** Seven closed captures whose work shipped in
briefs 08–27, plus `profile-delete-orphans-compiles` and
`swallowed-compile-status-write`, which duplicated live briefs 45 and 46. Each
named the brief that shipped it, every one of those briefs is in `done/`, and
`log.md` records all of them — the copy went, not the history.

**Four promoted into five briefs, after a grill.**

- **47 — bibliography label width.** `widestLabel` is parsed at
  [`doc/build.ts:1938`](../packages/typeset/src/doc/build.ts) and read nowhere;
  `listSpacing` uses a fixed per-depth margin. Invisible at one or two digits,
  wrong past `[99]`. Same shape as brief 39's `tabular` defect: legal input, no
  diagnostic, wrong picture — so the acceptance asserts **coordinates**, and
  requires the five goldens to stay byte-identical rather than be re-baselined.
- **48 — orphan-thumbnail reaper.** Owner chose a **startup sweep** over the
  on-demand admin route I recommended. The objection stands and is written into
  the brief rather than dropped: this deletes files on every boot, including an
  unintended one, which is the 2026-08-29 incident's exact hazard class. So the
  guards are specified as load-bearing — build the keep-set from **every** row
  through `coverOwnerId` (a converted book and its source share one thumbnail,
  and a filtered list deletes a live cover), never delete on a partial read or an
  empty keep-set against a populated table, and log every deletion by name.
- **49, 50, 51 — the notes follow-ups the owner actually wants.** Export to
  PDF/image, folders, and a richer ink tool set. **Export goes server-side**, and
  not for effort: `apps/web` has no PDF library and three briefs (15–17) went into
  trimming its payload, while the server already has `pdf-lib` in the tree and
  brief 40 built an SVG-path→PDF emitter — the same problem solved once here. The
  editor's ×1000 viewBox geometry is already a vector description of the page.

**Two follow-ups deliberately not built, and the reason is worth keeping.**
*Handwriting→text* stays out: it needs an ML/OCR service, which is what the
2026-07-20 grill ruled against on the self-hosted, no-heavy-deps ethos (D14/D21).
*Offline editing* was offered and declined — it is the largest of the five and
the only one needing genuinely new semantics, because last-write-wins (what the
progress sync uses) **loses ink** when two devices edit one page.

**Brief 50 carries a caveat rather than a silent assumption:** the real library
holds **2 notes**. Folders solve an organisation problem that does not exist yet.
The spec is correct whenever it is built; *when* is a scheduling call.

**Brief 51 refuses to start in code.** Nibs are taste, and D33 makes Reading Room
enforceable — so its first acceptance criterion is that the owner has seen the
candidate nibs side by side and picked. It also names the back-compat trap that
matters more than the nibs: widening the `NOTE_TOOLS` enum means a note saved
with a new nib **fails to parse** on an older client, so it specifies a permissive
read (unknown tool renders as `pen`). Losing a nib style is a blemish; losing the
notebook is not.

Roughly twenty links pointed into `todos/` from immutable `done/` briefs and from
`log.md`. All **de-linked** — the label survives as code text and every claim
stands. `bash corpus/lint.sh` passes.

## [2026-08-29] corpus | Housekeeping — CLAUDE.md to the root, HANDOFF + test-plans retired, todo backlog reconciled

No app code touched. Four cleanups, each verified against the tree rather than
against what the corpus claimed.

**`corpus/CLAUDE.md` → `CLAUDE.md` (repo root).** The file carried two
project-wide, load-bearing things — the Atrium one-liner and the **D33 design
enforcement** checklist every `apps/web` change must run — and neither was
auto-loading, because a root `CLAUDE.md` is read at session start and a
`corpus/`-local one is not. That is a plausible cause of the design checklist
being missed on frontend work. Moved whole rather than split, so there is one
file to keep true; every prose path inside it was rewritten for the new depth
(`index.md` → `corpus/index.md`, `wiki/design.md` → `corpus/wiki/design.md`), and
`corpus/index.md`'s two pointers now go up a level.

**`corpus/HANDOFF.md` retired.** Checked all seven of its follow-ups before
deleting: #1 stale covers and #4 the `/atrium/` deploy rename were done
2026-07-20, #5 notes page templates the same day, #3 the PWA icon PNGs in brief
27, and #7 agent-browser is now a working MCP server. #6 is D32 standing policy,
not work. Only **#2 (music/video never visually exercised — no sample media on
the box)** was still true, and briefs 42/43 have since superseded it by giving
video real covers and browser-verifying the grid. Everything durable in the file
already lives in `log.md` and `status-history.md`; it was a snapshot of one
session in July, kept six weeks past its use.

**`corpus/test-plans/` deleted** (TP-01…TP-06 + both RESULTS). Last run
2026-07-20. TP-01 still specified *"Quiet Paper"*, *"Recent Reads"* and
`design/stitch_extracted/screen.png` — all three **explicitly superseded** by D33
/ Reading Room in briefs 27–33 — so a fresh agent following the plans would have
been handed a UI spec that contradicts `wiki/design.md`. That is worse than no
plans. Per-brief browser verification replaced the practice anyway (briefs 40 and
43 were verified that way, findings straight to this log). `routing.md`'s
"does it actually work in a browser?" row now routes to the `agent-browser` tools
+ `playwright/`, and notes that the `ui-test-plans` skill can re-scaffold written
plans against the *current* UI whenever a run wants them.

**Todo backlog reconciled — 12 files, each checked against the code.** Four
closed as fully shipped: `group-library-by-metadata` (brief 21),
`improve-loading-state` (brief 10), `in-app-catalog-download` (brief 22, with the
broader OPDS research noted as deliberately unbuilt), and `video-covers` (briefs
42 + 43). `rebrand-to-media-gallery` closed too — all four items its promotion
note left open are settled. It was holding one piece of real work, the
`/ebook-reader/` → `/atrium/` **server cutover** (config done in vps-deploy on
2026-07-20, never run: no SSH from the build box); surfaced to the owner, who
**dropped it** — the commands are in the 2026-07-20 entry below and that is
tracking enough. `notes-tab` kept its unbuilt follow-ups, which the merge below
then resolved.

**Left alone, correctly.** `bibliography-widest-label-unused` and
`orphan-thumbnails` are open and accurate. `profile-delete-orphans-compiles` and
`swallowed-compile-status-write` stay `promoted` — briefs **45** and **46** are
still in `todo/`, and both were re-checked in the source: `profile-routes.ts`
contains no cancel path at all, and `latex-compile.ts`'s `finally` still swallows
`setLatexCompileStatus` failures identically for a benign zero-row `UPDATE` and
for `SQLITE_BUSY`/`SQLITE_FULL`.

**Two directories named for todos, and both were load-bearing.** `corpus/todos/`
was prose capture (pre-spec); `corpus/briefs/todo/` is numbered, ready-to-build
specs — the corpus-flow lifecycle, not a duplicate, so neither was removed here.
**Superseded the same day:** the owner then chose to merge them into one queue
(see the entry above), which deleted `corpus/todos/`.

De-linking note: `log.md` and `briefs/done/18` reference the retired files. Both
are immutable historical records, so the **links** were converted to plain text
with a "retired 2026-08-29" marker and every claim left standing.
`bash corpus/lint.sh` passes.

## [2026-08-29] verify | Briefs 40 and 43 checked in a browser — two defects that nothing else could have caught

Both briefs had been closed with a recorded verification gap. Closing those gaps
found a real defect in **each**, and in both cases every other signal was green:
tests passed, typecheck passed, the rendered artefact looked right.

**Brief 40 shipped an engine the app could not use.** The preview reported *"8
errors — this engine does not implement `$...$`, math typesetting is brief 40, a
separate future brief"*. Two causes, both invisible from inside
`packages/typeset`: `apps/api` imports the **built** package and `dist/` was a
day stale, and `latex-worker.ts` never injected a `MathRenderer` — `compile()`
is sync while `createMathRenderer()` is async, so it has to be passed in the way
fonts are, and nothing did it.

**The brief's own "Files you must NOT touch: apps/api" made its headline
acceptance unreachable.** Its reasoning — brief 38 "already displays whatever
diagnostics this produces; it needs no change to show new ones" — is true of
diagnostics and false of rendering. Fixed in the worker, with brief 44's rule
re-checked: still zero relative imports into `apps/api`. Measured end to end,
prose-only **867 ms**, math **996 ms** warm, **1387 ms** cold; the renderer is
built unconditionally because a source scan for `$` would be a *guess* about
what expansion produces, and being wrong means a valid document reporting "no
math renderer was supplied".

**Brief 43's title initial was rendering behind the tile.** 18 correctly-hashed
spans existed at 72–128 px with real boxes and computed visibility `true`, and
were invisible in every theme. `-z-10` put the letter behind the **ancestor's**
tinted ground — `CoverCard` paints it, not `CoverFallback` — rather than behind
its own siblings. Fixed by dropping the negative z and making the glyph and
title `relative`; verified on a seeded 18-item grid in light and dark, with
D33's tint test passing by construction since the ground is untouched.

**The math gate was widened** on the owner's call: `gather*`, `\displaystyle`,
`\boldsymbol`. `\boldsymbol` was a real bug rather than a scope question — it
reported `undefined-command` because MathJax's base input lacks it and
`autoload` is dropped, so ordinary amsmath read as a thing that does not exist;
fixed by naming both the component and the package at init. `\begin{math}` was
admitted and **not delivered**: an environment's body is never parsed in math
mode, so it is a parser change rather than a widening, and it stays refused with
a message naming the spelling that works.

**Incident — the API was booted against the real library, no data lost.**
Resuming after a quota interruption, the scratchpad holding the storage-root
redirects had been wiped, so `. env.sh` failed silently and the servers started
with default roots. That applied briefs 34 and 41's pending migrations to the
real database. They were due, had been tested against a copy, and converged as
predicted — 5 books, 9 files, 7 thumbnails, 3 users, 4 profiles, 9 progress rows
and 2 notes all intact. **What failed was the control's failure mode, not the
control**: a redirect sourced from a file is *silently optional*, because if the
file vanishes the command still succeeds and the servers still start, just
pointed somewhere else. The practice is now to set the roots inline in the
command that starts the server and assert every one resolves inside the scratch
base before anything starts. Recorded in
[wiki/open-questions.md](wiki/open-questions.md).

**Filed:** brief 45 and
brief 46, promoted from brief
44's review — both can wedge an account's compile slot.

**The pattern across this whole run, worth stating once:** three of the four
defects found were **diagnostic-free wrong pictures** — a short `tabular` row, a
silently-dropped formula, an invisible initial. None of them could be caught by
the loud-failure contract, because in each case nothing was unimplemented and so
nothing had anything to report. Geometry needs assertions on coordinates, every
dispatcher over a union needs a `never` guard, and a feature is not verified
until someone has looked at it in the product.


## [2026-08-29] build | Briefs 40 and 43 shipped — the brief backlog is empty

Every brief 01–44 is now in `briefs/done/` or `superseded/`. **637 tests** (from
506 when this backlog started), typecheck clean across four workspaces, both
apps build, all five goldens byte-identical.

**Brief 40 — the engine sets mathematics.** MathJax v4 SVG through our own
SVG→PDF emitter, gated to the declared subset (D41). Inline math on the text
baseline, displays centred with numbers at the margin, `\ref` through the
existing reference pass, growing delimiters, matrices, integrals, symbol
coverage. Built as three parallel chunks against disjoint files, then a layout
chunk.

**The defect worth remembering.** Wave 1 left math **silently dropped**:
`layout/vlist.ts` had no arm for either new kind and **neither dispatcher was
exhaustiveness-checked**, so growing the `Inline` and `Block` unions produced no
typecheck error. A document with `$x^2 + \alpha$` and a numbered `equation`
compiled to a valid 5172-byte PDF with **zero diagnostics and no mathematics on
the page** — while `\ref` still resolved, so even the labels looked healthy. The
contract chunk found it and correctly refused to reach into `src/layout/`; the
controller reproduced it before dispatching the fix. All three dispatchers now
carry a `never` guard, and that is the actual lesson: the bug class is not "math
was forgotten", it is **"a switch over a union can grow in silence"**.

**A real purity hole closed.** Leaving MathJax's `require` and `autoload`
enabled lets a *document* trigger a component load off disk — `\require{physics}`,
or even a plain `\color{red}{x}` via autoload. Same class as `\write18`, arriving
through a dependency rather than our own code, and it would have falsified the
no-I/O claim the engine's security design rests on. Both dropped alongside
`noundefined`. Two more v4 behaviours had to be switched off: fonts load lazily
in ~40 ranges so a cold `\mathbb{R}` *throws* (warmed at construction, with a
test sweeping the symbol corpus), and v4 line-breaks inline math by itself.

**Deviations, each deliberate and recorded in the brief:** `page.ts` was on the
must-not-touch list and is touched — a `PlacedMath` variant, a `case` arm, and
the guard, with **none** of the page-*breaking* algorithm moved. `<rect>` joined
the SVG emitter's scope because it carries every fraction bar and radical rule.
SVG arcs are refused with a diagnostic rather than implemented, MathJax emitting
none.

**Known gaps, reported rather than hidden:** per-line numbering inside a
multi-line display is not implemented (`\begin{align}` is one MathJax run, so
per-line baselines live inside a single SVG) and says so at the display's own
line. The gate is literal about the In list, so `\displaystyle`, `\boldsymbol`,
`\mathfrak` and friends are refused despite rendering — D41's accepted cost.
`gather*` and `\begin{math}` are refused while `align*` and `\(…\)` work; those
read as brief transcription slips and were left pending the owner rather than
widened unilaterally, since the strict gate was an explicit choice.

**Brief 43 — coverless tiles, with D42's second axis corrected on measurement.**
A hashed title initial whose size and corner vary, six variants. The
ground-lightness ladder D42 originally specified was built, reported as passing
D33's tint test, and **the claim did not survive checking**: the kind signal
(closest pair) is 0.0194 in OKLab while the lightness spread was 0.1871 — ~10×
stronger, so the grid would have read by lightness rather than kind, the exact
inversion the brief exists to prevent. Sweeping the range found no working
value; the window is empty because Reading Room's tints are near-achromatic, not
because the arithmetic was tuned wrong. Both axes moved onto the letterform and
the ground reverted, which also makes a tile *with* artwork untouched by
construction rather than by a gate.

**How the wrong answer passed its own check**, kept because the lesson is about
the fixture: the first build verified the tint test with swatches **grouped by
kind** — same-step across kinds, same-kind across steps, examined separately.
That is precisely the arrangement that hides the failure, which only shows up in
the mixed grid the test describes.

**Verification.** Brief 40's replaced acceptance criterion (no TeX exists here,
and D38's point is that Atrium depends on none) was met by rasterising a
paper-shaped document at 2× and looking at it: 7 formulas, one page, one
pre-existing `\date` warning. One suspected defect was chased and **disproved** —
line spacing looked tight around a tall inline fraction, but measurement showed
the baseline gap opening from 12pt to 13.85pt with 8.05pt clearance, `\lineskip`
firing exactly as TeX specifies.

**Two verification gaps, recorded as gaps:** brief 40 was driven through the
engine directly rather than brief 38's editor in a live browser, and brief 43
has no real coverless grid to look at — the library holds two coverless items.

**Corpus:** `wiki/typeset-math.md` split out of `typeset.md`, and
`wiki/status-history-v1.md` split out of `status-history.md`, both on the
200-line rule.


## [2026-08-29] build | Briefs 44, 42 and 39 shipped — worker thread, video covers, figures/tables/bibliography

One backlog run on branch `briefs-44-42-39`, cut from `main` at brief 38.
**Typecheck 0, builds 0, 506/506** (from 332). All four brief-37 goldens
**byte-identical**.

**Brief 44 — the engine runs on a `worker_thread`, and cancel is real.**
`latex-compile.ts` spawns `latex-worker.ts` per compile; `compile()`'s
synchronous contract is untouched — only where it runs changed. Measured: a
**10.4 s** compile left the spawning thread with **514 heartbeats, worst extra
gap 1 ms**. Worker-per-compile is a ruling, not an implementation detail: a
reused worker cannot be `terminate()`d without destroying the next compile's
host, so stopping it must be cooperative — exactly what cannot work against an
engine that never yields. 3 finders, 3 Important, all fixed. The one to carry
forward: **a "re-check the flag" fix on a synchronous-resume path needs an
`await`** — the microtask queue drains fully before any timer or I/O callback,
so a re-check with nothing to yield on cannot observe a flag an inbound request
set. Proven with a three-way rig after the controller specified the fix wrongly.

**Brief 42 — video covers, decoded in the browser (D40).** `<video>` → seek →
`drawImage` → `toBlob`; no ffmpeg, so brief 23's declined binary stands. Capture
at upload (3 candidates, highest luminance variance) **and** as a backfill on
first playback — which is what covers the existing library with no re-upload and
is the iOS mitigation. Native aspect at a 640 bound (`fit: "inside"`),
letterboxed in a `4/3` tile. 2 finders, fixed. **Everything iOS is unverified —
no device here**; `MAX_ATTEMPTS_PER_SESSION = 2` exists to reserve an attempt for
the backfill after an upload-time failure and must not be reduced to 1.

**Brief 39 — the engine sets a paper, not just a report.** Floats with `[htbp]`
and a deferral queue, `\includegraphics` embedding real PNG and JPEG, `tabular`
with two-pass column measurement and rules, and a `.bib` file becoming numbered
citations. Images embed **verbatim** where they can — PDF's `/Predictor 15` is
PNG's own scanline filtering and a `/DCTDecode` stream is a JPEG datastream — so
every PNG chunk's CRC is verified instead, since those paths never look at a
pixel. Built as one contract chunk plus four typed stub seams; three ran
concurrently with two shared files reserved to the controller, and **zero writes
were lost**.

**Brief 39's review ran late — after its code was committed — and broke the
pattern.** For five builds running, every serious defect had spanned chunk
boundaries. This one lay *inside* a single owned file: a `tabular` row that
stops short of the last column had its `HBox` end at the last written cell, so
the table's right-hand `|` border was drawn partway across the grid and every
vertical rule past the short row vanished. `a & b \\` in a `{|l|l|l|}` is legal
LaTeX — `\halign` supplies the omitted entries. **A diagnostic-free wrong
picture is the one failure mode the loud-failure contract cannot catch**, since
nothing was unimplemented and so nothing had anything to report; the pre-existing
test asserted the case "stays quiet", which it did, while rendering wrongly.
Fixed by padding short rows the way `\halign` does, with a regression test
comparing each row's rule x-positions against the full row's — confirmed to fail
without the fix. Cleared on inspection: the deferral queue's prefix invariant and
termination, the PNG/JPEG walks (bounds, CRC, CMYK, progressive, interlace all
handled), and the bibliography's `[?]`-plus-diagnostic on an unknown key.

**Corpus corrections this closeout made** — two wiki claims the code had
falsified: `latex.md`'s "Known limitation" said `compile()` blocks the API and a
cancel cannot be delivered (**all four of its statements were inverted by brief
44**), and `design.md`'s tile line said "video 16:9 (kept from brief 25)" when
the box has been `4/3` since brief 25/29 — dormant-wrong before brief 42, and
operative after it. `decisions.md`'s summary still said D1–D38.

**Filed, not fixed:** three todos — `DELETE /profiles/:id` never cancelling the
compiles it orphans (the root cause of one of brief 44's findings), a swallowed
`setLatexCompileStatus` failure that can wedge an account until restart, and
`BibliographyBlock.widestLabel` being parsed and never used.

**Not verified by eye:** brief 39's "check a paper-shaped document in brief 38's
preview" criterion — no browser run this session.

**Open for the owner:** brief 40 needs a **34.3 MB** `mathjax-full@3.2.2`
(Apache-2.0, server-side only) — not added, awaiting a yes. Brief 43 is held
until there is a real count of coverless videos surviving 42's backfill.

## [2026-08-27] build | Brief 38 shipped — LaTeX in Atrium

10 chunks (6 senior, 4 junior), 6 waves, 3 scoped finders, 2 fix rounds.
~6,600 lines of new source. **Typecheck 0, build 0, 332/332.** Verified live in
a browser against the real database; every test artifact removed afterwards and
the library ended exactly as it started — 5 books, 9 files, 7 thumbnails.

**The whole loop works on real data.** A project compiles with our own engine —
no TeX, no binary — the PDF previews beside the source, diagnostics carry file
and line and clicking one moves the caret, and three publishes produced **one**
library card with versions 3/2/1 and a cover extracted from page 1 of our own
output.

**The brief was wrong about one thing and it was caught before dispatch.** Step
6 said to point `books.file_path` at the newest version's PDF; brief 41 had
dropped that column hours earlier. Publish now writes to the *derived* library
path instead, and `document_versions` was created without the two path columns
the brief's DDL listed — reintroducing stored paths in a new table would have
undone D39 on its first day. Both corrections dated in the brief.

**Fifth build running: every serious defect crossed chunk boundaries, and none
tripped a gate.** Three finders returned 13 findings (3 Critical, 6 Important):

- The compile preview mounts a second `PdfReader` against the **shared reader
  store**, so scrolling it — then losing a 1.2 s race with the next book's
  download — overwrote that book's saved position. The same bug class brief 35
  already shipped and fixed once.
- The editor's file-text cache was `staleTime: Infinity` and writes never
  updated it, so switching files and back **reverted a saved edit** and the next
  keystroke PUT the stale version over it.
- `flush()` was fire-and-forget, so compile and publish could run against the
  previous autosave — despite the code asserting "flush() FIRST, always". For
  publish, those stale bytes become a permanent version.
- Publish read `published_book_id` from a snapshot taken **before** the compile,
  so two racing publishes could each create a card — the exact thing decision 8
  exists to prevent.
- A leaked job-map entry would have wedged compilation **account-wide with no
  reaper** if the status write threw between claiming and scheduling.
- The size cap was bypassable past 32 directories deep, and the same truncation
  **silently dropped those files from a published version's zip** — defeating
  the one reason the zip exists.

Both fix rounds worked to the right standard: reproduce the failure against a
pre-fix variant first, then show it gone. Not assertions.

**A diagnostic code was borrowed for the third time, and caught for the third
time.** A wall-clock stop was reporting `budget-exceeded`, which means the
*deterministic* step budget — the same document stopping in the same place,
which is what makes it testable. A wall clock stops somewhere different every
run. Added `stopped`; conflating them tells a writer to go simplify a document
that was never too complex.

**Decided during the build:** deleting the entrypoint is refused (409) rather
than silently repointed or left dangling; a published document's `source` is
`latex`, not `upload`; the monospace source pane is a recorded, bounded
exception to the two-family type rule.

**Deferred deliberately, now brief 44:**
`compile()` is synchronous and blocks the API process. Fine at ~80 ms, but it
means a cancel cannot reach a *running* compile and a compile on one device
stalls another — which sits badly with D36's premise. Briefs 39 and 40 make
compiles longer, so 44 should land before 40.

## [2026-08-27] build | Brief 41 shipped — derived storage paths, and a sandbox that works

4 chunks (3 senior, 1 junior), 3 waves, 3 scoped finders, 1 fix round.
Typecheck 0, build 0, **332/332 tests**. The owner's database is byte-identical;
it migrates on the next real boot.

**The capability this brief created got used on itself.** Every destructive
check ran against a copy with all three storage roots redirected — which is
precisely what was impossible before, and precisely how a book was destroyed on
2026-08-25. Chunk 1 (the overrides) was gated on my own proof, not the agent's
claim, before anything else was allowed to run.

**The review's best finding was against the brief, not the code.** Brief 41
asserted that deriving paths is "a *repair* for rows from an old checkout". That
is an assumption. For a row whose stored path disagrees with the derivation, the
stored path is the **only surviving record of where those bytes are** — and the
migration dropped it unread. The finder's framing carried it: this repo's other
destructive migration, `migrateToProfileScope`, verifies row counts and rolls
back, and this one had no verification step at all. The migration now reads both
columns first and warns, naming every drifted row and its old location. Proven
by seeding one drifted row into a copy of the real DB: one drift line, four
healthy rows correctly silent.

**A latent type hole worth the fix.** `coverOwnerId` declared `converted_from?:`
optional, so the wire-shaped `LibraryBook` — which spells the link
`convertedFrom` — satisfied it structurally and resolved to the conversion's own
id: a cover that never loads on read, the wrong file unlinked on delete. No live
call site, but the optionality had disabled the type system on the single most
expensive mistake in the change.

**Discovered, unrelated:** the real database is **pre-brief-34** (no
`converted_from`) while `reading_progress` is already profile-scoped — so brief
35's migration was applied directly during that build, and the API has not booted
with brief 34's code since. Convert has never run against the real library. The
next boot runs brief 34's column additions and brief 41's drop together; that
combined path was tested and converges.

**Deleted, not replaced:** `reconcileMissingCovers`, `clearCoverPath`,
`listBooksWithCover`, `clearBookCover` and the boot reconcile. They existed to
repair DB/disk drift; making the disk authoritative stops the drift being
representable, so the repair has nothing to repair. That is the shape worth
repeating — the best outcome of a correctness fix is machinery you get to delete.

**Accepted, not fixed:** one `existsSync` per book per `GET /library`, and a
converted pair paying two stats for one shared file. Priced in by D39. A finder
filed it anyway because it was deliberately not told the cost was already
decided — which is the right way to test whether a priced cost still looks
defensible from outside.

## [2026-08-27] grill | Every open question closed — D39, D40, briefs 41-43

Seven questions, one at a time, at the owner's request. The whole of
`open-questions.md` is now decided; nothing is built yet.

**The three long-running threads turned out to be one bug.** `progress`/`fraction`
was cosmetic, but the other two — dead rows after a checkout move (open since
2026-07-07) and the untestable file directories (2026-08-25) — share a single
cause: **the API persisted absolute paths while two of its three storage roots
could not be redirected**. That is why pointing a test at a copied database
still reached the real files, and why brief 34's verification destroyed a book.
Both halves are fixed together in brief 41 (D39): all three roots become
overrides, and paths derive from `id` + `format`.

**Two findings made the fix much cheaper than it looked.** Every *write* already
derives its path — `filePathFor` / `coverPathFor` are what uploads, catalog
downloads and conversions all call — so the stored column was a cache of a pure
function whose only capability was to disagree. And cover *ownership* was already
encoded: D34's `converted_from` is exactly the "whose thumbnail is this" relation,
so the derivation needed **no new column**. That let the decision go further than
planned: `cover_path` is dropped and `hasCover` becomes a disk check, so the DB
cannot drift from disk — which **deletes `reconcileMissingCovers` and
`clearCoverPath`**, machinery written to repair a drift that stops being
representable.

**A question answered by fact rather than by decision.** video-covers listed a
trust boundary on `POST /library/:id/cover` as an open call. `books` has no
`user_id` — the library is install-wide, only progress and notes are scoped
(D35) — so setting a cover is strictly *less* privileged than the delete route
already unscoped. There was nothing to decide. Recorded in D40 so it is not
re-asked.

**And a decision that was narrower than its record.** Brief 23 reads as *no video
covers, ever*. What was actually declined was the **ffmpeg binary**; frame
extraction was just the only route on the table. mp4/webm are accepted formats
*because the browser decodes them* (D12), so the browser does the capture and the
declined dependency stays declined. Capture runs at upload **and** as a playback
backfill — not redundancy: the backfill is what covers the existing library, and
it is the iOS Safari fallback.

**Corpus corrections found while checking claims:** open-questions.md said the
offline store was "already at v2" — it is at **v4**, and its v3→v4 upgrade had
already rewritten every progress record successfully, which is what made the v5
rename a known shape rather than a new risk. The video-covers todo said the
coverless video tile is "identical to the book one" — brief 25 gave each kind its
own glyph and D33 its own tint; what is actually identical is every video tile to
every *other* video tile, which is a different (and smaller) problem, now brief 43.

Briefs written: **41** (storage, gates 38), **42** (video covers, needs 41), **43**
(coverless tile readability, needs 42). Build order: 41 → 38.

## [2026-08-26] build | Brief 37 shipped — Atrium's own typesetting engine (D38)

`compile()` takes a `.tex` file map and returns a PDF. Ours, in TypeScript, no
TeX involved. **10,708 lines of engine, 5,335 of tests, 332 tests green** — and
the repo's first test suite, because a typesetting engine without golden tests
is unmaintainable: every layout change silently moves every line on every page.
Built via plan-split-dispatch: 9 chunks, 5 waves, then 3 scoped finders and 2
fix rounds. Verified by rendering pages and looking at them, not only by golden.

**Purity replaced sandboxing.** Brief 36 spent a section on confining Tectonic.
A pure no-I/O function *deletes* that problem: no shell escape is written, so
`\write18` cannot exist; `\input` resolves against an in-memory map, so
`/etc/passwd` has nothing to reach. A deterministic step budget replaces the
wall clock — reproducible where a timer is not.

**The brief named `pdfkit` and it was wrong.** Measured before dispatching: it
`readFileSync`s its bundled `Helvetica.cjs` during *document construction*, even
when only a custom font is embedded. That would have put filesystem access
inside `src/` and closed the browser path. Switched to `pdf-lib`, which does
zero filesystem calls. **Briefs 39 and 40 were written naming pdfkit too and
have been corrected in place** — an unstarted brief carrying a disproven
dependency is a trap, not a record.

**Two upstream bugs found and fixed rather than worked around.**
`@pdf-lib/fontkit` writes `cff.length` into the CFF header's `offSize` byte — 6
for every Latin Modern face, where the spec allows 1–4 — which made poppler
render **every page in a substitute typeface**. Silent, catastrophic, and
invisible to any layout test. `@unified-latex` parses a CRLF as a paragraph
break and drops position data on boundary whitespace inside macro-gathered
arguments; both fixes are exact rather than approximate.

**Seven bugs came from attacking the engine, none from the gates.** The worst:
`\label` inside a `\section{}` title made `\pageref` print the table of
contents' page — three chunks each correct alone, sharing one `Inline[]` between
a heading and its ToC entry. And `\begin{equation}` reported
`undefined-environment` ("not a thing") instead of `unsupported` ("not yet"),
while stuffing a non-string into a field the shared schema validates at brief
38's API boundary — it would have surfaced as a serialization failure in a
different package entirely.

**The recurring lesson, now three briefs running (34, 35, 37): every serious
finding spanned files owned by different chunks, and none tripped the gates.**
Per-chunk verification was honest and still insufficient, because each chunk was
right about its own half. Two of this brief's findings were defects in the
controller's *own* fix — latching "already reported" on a diagnostic code that
two unrelated failures also used, which could swallow a genuine budget
exhaustion and truncate a document silently. Budget the scoped review on 39 and
40 accordingly; it is not optional.

**Left knowingly:** footnotes never split across pages (a too-tall note now
reports rather than overflowing silently), `\raggedbottom` is hard-coded, ToC
dot leaders fall back to `\hfil` when an entry wraps, and `geometry` validates
paper but not text dimensions.

New `wiki/typeset.md`. Brief 38 (the editor) is unblocked and next.

## [2026-08-26] decision | Atrium will write its own typesetting engine (D38, brief 37)

**D37's engine clause is revised before a line of brief 36 was built.** The
owner walked the engine question from Tectonic → SwiftLaTeX → "why an external
engine at all", and the answer landed on **our own TypeScript library**
(`packages/typeset`, brief 37). Nothing else in D37 moves: drafts, publishing,
versions and the editor stand exactly as grilled.

**What the research actually turned up**, since it is what makes the decision
defensible rather than romantic:

- **SwiftLaTeX cannot compile at all today.** It fetches every class and font
  from a package server; `texlive.swiftlatex.com` has **no DNS record** and
  `texlive2.swiftlatex.com` returned **HTTP 522 on 4/4 attempts**. The engine is
  local, the package tree never was — which also corrects the claim that it buys
  offline compilation.
- **The scale of real TeX, measured not guessed:** `tex.web` is **25,010 lines**
  of literate Pascal; the LaTeX kernel is **79 `.dtx` files, 4.81 MB**, before
  `article.cls`. **Typst's team looked at reimplementing TeX and designed a new
  language instead** — the single most useful data point on the question.
- **WASM turned out to be unnecessary.** It was only ever needed to run someone
  else's C. Writing it ourselves, TypeScript runs in Node *and* the browser with
  no toolchain and no artifact — so the owner's "no second language" constraint
  made the design simpler, not weaker.
- **The JS stack is well supplied:** `@unified-latex` (AST, maintained),
  `fontkit` (47M/mo), `pdfkit` (24M/mo), `hypher`, `mathjax-full`. We borrow
  glyphs and PDF bytes; we write the engine.

**Two consequences worth remembering.** First, a **pure no-I/O function deletes
D37's sandboxing spec** rather than implementing it — `\write18` cannot execute
because we never write a shell escape, and `\input{/etc/passwd}` has no
filesystem to reach. A deterministic step budget replaces the wall clock.
Second, brief 37 brings the repo's **first test suite** (golden layout dumps,
not PDF bytes), because a typesetting engine without them is unmaintainable.

**The load-bearing caveat:** this is a LaTeX *subset* — syntax, not semantics.
It is defensible only because brief 36 decision 4 already established the owner
has nothing to import. If a legacy `.tex` corpus ever appears, D38 is the first
thing to revisit.

**Brief 36 is superseded; the work is re-planned as four briefs.** The engine
turned out to be too big to sit inside the editor brief, so it was split along
the lines that ship independently — and the order was chosen so a usable product
arrives second, not last:

| | | |
|---|---|---|
| **37** | Engine: foundation | test harness, prose, structure. Proves or kills the architecture |
| **38** | LaTeX editor | projects, compile, publish, versions — **end-to-end usable** |
| **39** | Engine: figures, tables, bibliography | |
| **40** | Engine: math | MathJax SVG + our own SVG→PDF emitter |

The reorder is the point: after **37** the engine can set a written report, so
**38** delivers something the owner can actually use, and **39**/**40** then
improve documents underneath a UI that already exists and needs no further work.
39 and 40 are independent — **swap them if most of what gets written is math.**

Brief 36's editor design was owner-confirmed over three grill rounds and is
carried into 38 unchanged; only the engine moved. 36 is kept in `superseded/`
because it records the Tectonic reasoning D38 had to answer.

## [2026-08-26] build | Brief 34 shipped — Convert (D34)

A PDF now offers a reflowable EPUB twin and an EPUB offers a PDF. A **converted
book** is its own `books` row linked to its **source book**, hidden from the
grid, so there is one card per book and each format keeps its own resume
position. Built via orchestrate → plan-split-dispatch: 6 chunks, 3 waves, 2
senior / 4 junior.

**The architecture paid for itself.** Linked rows made per-format resume, "which
format did I last use", and "no reader changes" all fall out for free — the
readers open a book id, as they always have. The whole cost is one
`WHERE converted_from IS NULL` on three list statements, which search, chips,
grouping and counts inherit because they run client-side over that list.

**D1 is revised, not overturned.** Its reason — "conversion discards reflow" —
was direction-specific and *inverts* for PDF→EPUB, which adds reflow. It was
right when only one direction existed. D15's 60s synchronous cap is revised
too; its 50MB limit and "no queue" stand.

**Review: 7 findings, 1 Critical, all fixed but two Minor.** The Critical was
reported by **two finders independently**, and is the run's lesson: deleting a
book never cancelled its running conversion, so the job runner kept its
single-flight slot claimed for a row that no longer existed — refusing every
other conversion in the app with a 409 naming the deleted book, unreleasable
because the cancel route resolves `getBook(id)` first and 404s once the row is
gone. Every component was individually correct. Nothing told the runner the book
was gone. Integration defects live in the gaps between correct pieces, which is
exactly what per-chunk verification cannot see.

Three more worth keeping:
- A cancel landing during the quality gate was ignored and the conversion
  committed anyway — the `cancelled` flag was read once, then two more awaits
  ran before the commit. A single early check is how that invariant rotted.
- A process death orphaned the output forever, because the converted book's id
  was a `randomUUID` living only in-process. Naming the in-progress file from
  the **source** row makes the leftover addressable, so a boot sweep can delete
  exactly it rather than hunting unreferenced files near real library data.
- Reading a converted twin never moved the library card: progress is recorded
  against the row you opened, and that row is hidden from the list. The card
  stands for the book now.

**A perf trap worth remembering:** mounting the convert control by importing it
from the route cost **+41 kB gzip** on the entry chunk — it dragged reader
chrome out of the lazy reader bundle and undid brief 15's code-splitting.
Passing the row down as *data* instead keeps it in the reader chunk; final cost
+1.15 kB. A typecheck never catches this and a reviewer rarely thinks to measure
it.

**An incident.** During verification an agent ran the whole-book-delete route
against a pre-existing row and **permanently destroyed one of the owner's
books**. `LIBRARY_DATA_DIR` redirects only the database, so a copied DB still
carries absolute paths into the real, gitignored file directories. It was
recovered only because an orphaned byte-identical duplicate happened to be on
disk — luck, not a safety net. `config.ts` now warns at the definition,
[wiki/open-questions.md](wiki/open-questions.md) records the real fix (make the
file directories overridable too), and a manual backup now lives outside the
repo. The practice, stated plainly: to test a destructive path, upload a
throwaway fixture and act on that — never on a row that was already there.

**Not verified:** this machine's Calibre has an `lxml`/`html5-parser` ABI
mismatch, so anything with an outline fails to convert. A clean 21-page PDF→EPUB
ran in 2.0s with `--enable-heuristics` confirmed on the spawned command line,
but the two-column and scanned-PDF readability judgements await a working
install.

`wiki/status.md` passed the 200-line rule and split: the dashboard keeps the
current snapshot and the briefs table, [wiki/status-history.md](wiki/status-history.md)
takes the archive.

See briefs/done/34-convert.md, D34, and
[wiki/conversion.md](wiki/conversion.md) (rewritten — every claim on the old
page was false).

## [2026-08-25] build | Brief 35 shipped — profiles (D35)

An account became a household and a **profile** a person in it. Reading
progress, notes and four reading preferences moved from user scope to profile
scope; switching is one tap with no credential (D35 — a profile is an identity
boundary and explicitly never a security one).

Built via orchestrate → plan-split-dispatch: 7 chunks in 3 waves, 3 senior /
4 junior. Wave 2 was interrupted twice by session quota mid-verification and
resumed from disk state rather than re-dispatched cold.

**The migration.** `reading_progress` is keyed on a composite PK, which SQLite
cannot ALTER, so both it and `notes` needed a create-copy-drop-rename rebuild
on a database holding real reading positions. It ran inside one transaction
with row-count assertions that throw rather than log; proven by injecting an
orphan row and watching the whole thing roll back, leaving the original schema
and all 9 rows untouched. The live DB was backed up first and never opened for
writing — every test ran against a WAL-consistent copy.

**Review: 10 findings, 3 Critical, all fixed but one Minor.** The pattern worth
keeping: *every Critical spanned files owned by different chunks, and none
tripped typecheck or build.* Per-chunk verification was honest and still
insufficient, because each chunk was right about its own half.
- A switch cleared the query cache but not the reader store, so the next
  profile inherited the previous one's resume position — and `use-progress-sync`
  wrote it back to *their* row. Progress invented on a book they never opened,
  fully online, no offline involved.
- An offline boot with the picker due hung on "Loading…" forever: the gate
  blocked on an empty profile list that nothing behind it could fetch. Fixed by
  caching the profile list on the device, so decision 6 survives with no
  connectivity.
- The preferences boot cache's legacy fallback was unreachable on precisely the
  load it was written for — `ebook-reader.profile` is new in this brief, so
  every existing device boots once with no profile id, and the `!profileId`
  guard returned `{}` before the fallback could answer.
- Offline progress was keyed by book alone, so a second profile's write
  destroyed the first's un-synced position permanently. Now keyed per
  (profile, book) at DB v4, migrated by pure copy.

**A verification lesson.** Chunk 5 proved "no theme flash" by aborting the
fetch and watching `data-theme` hold steady — genuinely good evidence, and
still wrong, because it tested with the profile key already populated. The
scenario that mattered was the one boot where that key does not exist yet. A
proof is only as good as the state it starts from.

**Deviations from the brief, all recorded in the brief's outcome:** the default
profile cannot be deleted; `notes.profile_id` is RESTRICT not CASCADE;
`GET /profiles/:id/preferences` added; `updateProgressSchema` gained an optional
`profileId` because step 7's requirement was otherwise impossible to satisfy.

**Corpus drift found and fixed:** `performance.md`'s headline "123 kB gzip
entry" is a brief-15 number never re-taken across briefs 19–33. A build at the
commit before this brief measures **195.76 kB**. Brief 35 itself costs +4.90 kB
gzip, measured by building both trees rather than guessing.

See briefs/done/35-profiles.md, D35, and
[wiki/architecture.md](wiki/architecture.md).

## [2026-08-24] grill+todo | Brief 36 (LaTeX) grilled and rewritten — D36, D37

Three rounds. **Why it belongs here** reframed the product: owner said LaTeX is in
Atrium *"for the same thing as notes… like a personal cloud space"* — so D32's
"media gallery + Notes" framing is superseded by **D36: your stuff, reachable
from anywhere**, media you collect plus documents you author. Notes was the first
thing that didn't fit "gallery"; LaTeX is the second, and two is a pattern.
PRODUCT.md gets rewritten in the brief rather than drifting a third time.

**D37** settles the rest. Engine is **server-side Tectonic**, decided by two
answers — light phone edits (not authoring) and online-only — which removed every
reason to run TeX in the browser: SwiftLaTeX/WASM buys offline compile nobody
asked for, at multiples of the entire 3 MB shell, on the phone, against briefs
15–17's payload work (the app's whole initial JS is 123 kB gz). Sandboxing is
spec: shell escape explicitly off, paths confined, short wall-clock timeout,
capped output. **Draft vs published** is the spine: a draft lives only in
`/latex` and never appears in the gallery; publishing creates **one** library
entry that accumulates **versions**, each storing its PDF *and a zip of the whole
project* so it can be rebuilt. `books.file_path` tracks the newest version so the
file route, offline download and reader work unchanged. v1 is deliberately three
features; autocomplete, SyncTeX, collaboration and templates are out. Editor is
CodeMirror 6 (Monaco is ~10× the entry chunk for one destination).

Three findings made the design cheaper: `PdfReader` takes a **`File`**, so the
whole preview half already exists unmodified; brief 34's job runner is the
compile machine; Notes established the per-profile authored-content pattern.

**Glossary split.** Adding the LaTeX terms pushed `glossary.md` past the 200-line
rule, so it split along D36's own line — collected vocabulary stays in
[glossary.md](wiki/glossary.md), authored vocabulary (Notes + LaTeX) moves to
[glossary-authoring.md](wiki/glossary-authoring.md), cross-linked. Same authority,
two pages.

Order: **35 → 34 → 36**. See briefs/superseded/36-latex-editor.md.

## [2026-08-24] grill+todo | Briefs 34 + 35 grilled and rewritten; brief 36 (LaTeX) filed

**Grill (five rounds, owner)** reshaped both briefs and produced **D34** and
**D35**.

*Brief 34 — Convert.* The architecture changed on the owner's call: a converted
book is **its own linked `books` row** (`converted_from`), not a sibling file on
the source's row — which makes per-format resume positions and "which format did
I last use" fall out of existing `reading_progress` rows for free, needs no
variant param in the reader, and decouples the brief from 35 entirely. Cost is
one FK plus a `WHERE` on three list statements; search being client-side means
search/chips/grouping/counts inherit the hiding, so one book stays one card.
Owner defined **Convert** as either direction and asked for both to be built, so
the stateless `/convert` export retires and the EPUB reader's Download-as-PDF is
reimplemented on top of library conversion — no capability lost. Async job with a
**24h** ceiling, cancellable, one at a time per account, reaped to `failed` on
restart; flat 30s polling **driven by row status, not a client flag**, which is
what makes "start it, refresh, return hours later" behave identically. Renamed
`34-pdf-reflow.md` → `34-convert.md`.

*Brief 35 — Profiles.* Owner's framing — *"an account is like a household,
profiles are for different persons from the household, they can change freely"* —
settled the shape: shared library, free switching, identity boundary and
explicitly **not** a security one. Preferences move **server-side** into a JSON
blob on the profile row (theme, font settings, page mode, TOC sidebar), revising
D9; found in passing that **font settings are not persisted at all today**
(`setFontSettings` writes only to Zustand), so this makes them durable for the
first time. Picker returns after **24h** idle, device-side — the fix for
`sessions` having no expiry, which would otherwise let a household tablet
attribute everyone's reading to whoever used it last.

*Brief 36 — LaTeX* (36-latex-editor.md),
**ungrilled**, filed on request. Three things fall out for free: `PdfReader`
takes a `File`, so the preview pane needs **no changes**; brief 34's job runner
is the compile machine; Notes established the per-profile authored-content
pattern D33 keeps out of the media grid. Engine recommendation is **server-side
Tectonic** over SwiftLaTeX WASM (single ~75MB binary with on-demand packages, D5
precedent, and no TeX engine shipped to a phone against briefs 15–17's payload
work). Brief treats TeX as the code-execution engine it is: shell escape
explicitly off, every project path confined, hard wall-clock timeout. Six open
questions listed for a grill, including whether the feature belongs in Atrium at
all.

Also corrected `status.md` (21/22 shown as todo though both are in `done/`;
27–33 missing entirely).

## [2026-08-24] todo | Brief 35 filed — Profiles: several readers behind one account

Owner asked for Netflix-style profiles and framed it mid-brief: **an account is a
household, a profile is a person in it, and switching is free**. That framing
settles the feature's two usual questions — the library stays shared (a household
shares its shelves), and free switching makes a profile an **identity** boundary,
explicitly not a security one (recorded so nobody later mistakes it for a
permission; housemates needing real separation are a second account). The brief
answers the "isn't this just more users?" objection head-on: D30 already gives
multi-account + shared library + per-user progress, so the whole delta is
friction — one tap vs. a password, a button vs. `scripts/seed.ts` over SSH.
Blast radius verified as exactly two tables (`reading_progress`, `notes`), ~10
prepared statements and four route sites; the session carries the active profile
(`sessions.active_profile_id`) so nothing about request authentication changes.
Three client-side traps flagged as data bugs rather than polish: identity-free
query keys, the offline pending-progress queue re-attributing reads after a
switch, and globally-keyed reader prefs. Migration is the risk — SQLite cannot
ALTER a composite PK, so `reading_progress` needs a create-copy-drop-rename
rebuild with row-count verification. Amends D30/D31. Filed as
briefs/done/35-profiles.md.

## [2026-08-24] todo | Brief 34 filed — Convert: the same book in either format

Owner asked for PDF→EPUB conversion with "show EPUB" / "show original" on PDF
books. Research finding that shapes the brief: `runEbookConvert`
([calibre.service.ts](../apps/api/src/features/library/calibre.service.ts)) is **already format-agnostic** —
Calibre infers both formats from the extensions, so `in.pdf → out.epub` needs no
change to the spawn wrapper; and `filePathFor(id, format)` already yields a
free, non-colliding `library/<id>.epub` beside the PDF. What is *not* reusable is
`/convert` itself — it is stateless (upload → temp workspace → download →
delete), the exact opposite of a persisted library-attached sibling. **D1 is not
a blocker:** its rationale ("conversion discards reflow") is direction-specific
and inverts for PDF→EPUB, which *adds* reflow; only its flat "never a reading
path" clause needs amending. Calibre's manual calls PDF *"a really, really bad
format to use as input"* (multi-column interleaves, headers/footers pollute the
body, no OCR), so the brief makes reflow opt-in, disposable, and quality-gated,
with "show original" as the designed safety net rather than a convenience. Three
decisions marked **[CONFIRM]** (async 202 + poll, per-variant locator, the
"reflow" vs "convert" naming split). Filed as
briefs/done/34-convert.md. Also corrected
`status.md`, which still showed briefs 21/22 as todo and was missing 27–33.

## [2026-08-24] capture | Video covers todo filed — capture a frame client-side

Owner asked for better covers on media files. Investigated: video is the only
kind with no real cover, and brief 23's blocker was the **ffmpeg binary
dependency**, not the feature — everything downstream of the frame
(`toJpegThumbnail` geometry, D25 disk storage, the cover route, `hasCover`, the
SW cover cache, the missing-file reconcile) is already kind-agnostic. Proposed
route needs no server binary: the browser already decodes mp4/webm (that is why
they are accepted formats), so capture the frame there — `<video>` → seek →
canvas → `POST /library/:id/cover`, with a variance-scored pick across ~3
candidate timestamps and a player-side backfill for existing items. Two gates
also hide any cover that does exist: the `format === "mp3"` guard around the
embedded-picture branch (mp4 `covr` is parsed and discarded) and `CoverArt`'s
`kind !== "video"`. Filed as `todos/video-covers.md`;
iOS Safari canvas behavior, the cover-route trust boundary, and whether this
warrants a decisions.md entry are left for the promote-time grill.

## [2026-08-24] done | Briefs 27–33 — the Reading Room rework shipped

Built via `plan-split-dispatch` in four waves on branch `reading-room-rework`,
one commit per brief, then a three-finder review pass and two fix rounds.
Wave plan: `27 → 28‖32 → 29‖33 → 31‖30`. **Not merged — owner controls git.**

**What shipped.** 27 tokens + the Newsreader/Archivo type stack + motion
primitives; 28 one home with kind as a filter chip (reversing brief 25's
per-type routes, kept as redirects) and the Shelves ⇄ Stacks UI removed; 32 the
reader at a 620px measure with the rail's drag preview on an anime.js timeline;
29 tinted tiles, badges dropped, the Continue strip in time-remaining, the
dropzone confined to the empty state; 33 Notes as its own destination; 31 a
player dock that survives navigation; 30 cross-library search. Per-brief
outcomes are appended to each brief in `briefs/done/`.

**Review found 14 findings, all fixed.** Two Critical: a new video inherited the
*previous* track's position (the handoff seed read the store during render,
before the load effect swapped the item), and the wordmark rendered in synthetic
bold (Newsreader 700 requested, only 400/500/600 self-hosted). Nine Important,
the sharpest being: the dock covered the reader's progress rail — its only
scrub control — because `fixed` readers ignore the shell's padding; the search
field ate a typed trailing space, so `the ` + `hobbit` became `thehobbit` and
matched nothing; and bold text inside EPUBs synthesised because the injected
iframe `@font-face` set registered weight 400 only, where the browser's own
serif had previously supplied a real bold cut.

**Gates were typecheck + build only — this repo has no test suite.** That is why
the review pass carried so much weight, and it is the single biggest reason to
be cautious about this branch. Three scoped finders (one opus on integration,
two sonnet on conformance and dead code) caught things no single generalist pass
would have; the parallel-lane build made seam bugs the dominant failure mode,
exactly as expected.

### Rulings
- [wave 2] first attempt died on a session quota mid-flight; only `router.tsx`
  had been written (brief 28, partial but correct) — kept, not discarded.
- [waves] batched at 2 agents after that, not 3, to bound what a quota kill loses.
- [brief 32] re-tiered opus → sonnet once the brief enumerated its own traps
  (raster staleness, one-seek-per-drag, D31 locators). It completed DONE with
  live browser verification — the reference-pattern rule working as intended.
- [brief 32] edited `routes/read.tsx`, outside its declared lane but claimed by
  nobody — accepted, because it flagged it rather than hiding it.
- [brief 27] the brief's own acceptance criterion ("payload down") was **wrong**:
  three families → two is still five faces → seven. The real waste was dead
  `.woff` fallbacks in the PWA glob; dropping them gave the reduction.
- [brief 28] `lib/library-prefs.ts` deleted rather than emptied; its two
  localStorage keys are orphaned in existing browsers and logged, not migrated.
- [brief 29] mixed-aspect baseline resolved by normalizing the tile *shell*
  (2:3 single-column, 4:3 across two) rather than accepting staggered captions.
- [brief 30] **controller ruling reversing an earlier instruction of mine**: chip
  counts now follow the active query. As first specified they reported
  whole-library numbers during a search, so a chip could advertise 8 and land on
  "No matches".
- [brief 33] deviation accepted: the notes list is a row list, not the comp's
  master-detail split — an architectural change, deliberately deferred.
- [review] my own check of the sepia `tint-book` collision was against `--paper`
  and passed; the finder compared against `--paper-container` and found ~5 RGB
  units. The finder was right.
- [briefs 25/28 + one todo] links to files brief 28 deleted were converted to
  code spans. Briefs stay immutable as *specs*; a dead link is not spec content.
- [reader.md] was straddling at 205 body lines. Fixed by reducing its "entry:
  library home" section to a pointer — the home is not the reader — rather than
  shaving padding to sneak under the cap.
- [process] agents left orphaned vite/API watchers three separate times. Cleaned
  up each time; worth a standing instruction in future dispatch prompts.

**Known and accepted, not fixed:** the Notes master-detail split; orphaned
`library:groupBy`/`library:groupView` localStorage keys; three unused exports in
`grouping.ts`; closing the dock while the video surface is mounted leaves an
orphaned `<video>`; glyph SVGs duplicated between `PlayerDock` and
`CoverFallback`; `AudioPlayer`'s coverless state shows bare text where the
library tile shows a kind glyph.

`bash corpus/lint.sh` passes. Typecheck + build green at every wave gate.

## [2026-08-24] decision | UI/UX rework locked — "Reading Room" (D33), briefs 27–33 filed

The owner rejected the current surface ("the main idea is good, I just don't like
the UI/UX"). Read the corpus + the shipped components, diagnosed the current home
from the code rather than from the July screenshots (which all predate the
library *and* the rebrand, so they were useless as evidence), then mocked **three
complete directions** as working screens rather than descriptions:

- **A · Reading Room** — Notion-calibrated; borrowed move: tinted content cards.
- **B · Vault** — Spotify-calibrated; borrowed move: content-first darkness.
- **C · Index** — Vercel-calibrated; borrowed move: hairline density, mono as a
  UI voice, with a live ⌘K palette.

Design study: <https://claude.ai/code/artifact/d4f543af-8e05-4a1e-850f-b14c924cf31e>

**Five faults the diagnosis named:** type became navigation (brief 25 promoted a
filter to an address); three rows of chrome before content; the dashed dropzone
squatting on prime real estate forever; a book-shaped design system worn by music
and film; and nothing that searches the library.

**Owner picked A.** Four scope questions were then settled: full sweep *including*
the notes editor; adopt Newsreader + Archivo **fully**; Notes stays its **own
destination**; Shelves ⇄ Stacks grouping is **dropped**. B's persistent player
dock was folded into A — it was the one genuinely new *capability* in the set
rather than paint, and nothing about A prevented it.

**Recorded as D33**, which revises **D27** (Quiet Paper as enforced system) and
D32's "evolved not pivoted" clause. `wiki/design.md` was rewritten end-to-end as
the Reading Room system — warm neutrals, four kind tints, the Newsreader/Archivo
split, a warm dark ground (`#141310`, so cover art stops reading sour), motion
rules, and a new conformance checklist including the **tint test** (strip every
badge; the grid must still read by kind). Full comps for home, reader, notes,
phone and empty state:
<https://claude.ai/code/artifact/3c194acd-f8fd-431b-964e-f74edb85a8d3>

**Vocabulary moved with it** (`glossary.md`): *Area* retired — kind is a filter
again, so **Chip**, **Tint** and **Dock** are the new terms; *Quiet Paper* →
**Reading Room**; *Shelves / Stacks* kept only as a retired-name entry so old
briefs stay readable. Also fixed a naming drift this surfaced: `globals.css` has
called the system "Quiet Gallery" since the rebrand while `design.md` still said
"Quiet Paper" — both names now retire together.

**Briefs 27–33 filed in `todo/`** (foundation → IA → surface → search → dock →
reader → notes), with dependencies stated per brief; 27 gates the rest, 32 can
run in parallel with 28–31. Motion idiom is **Motion Primitives**, with
**anime.js** confined to the progress rail; **SmoothUI was evaluated and
rejected** as a near-total overlap — two motion idioms in one app read as two apps.

**Nothing is implemented.** `status.md` says so explicitly, and every other wiki
page still describes the shipped pre-rework app, which is correct until the code
changes. `bash corpus/lint.sh` passes. **Uncommitted — owner controls git.**

## [2026-08-24] maintenance | Corpus synced to personal-skills v0.29.0 conventions

The project moved from personal-skills v0.23.0 to **v0.29.0**; this folds the
skill changes that have a corpus-side artifact into the corpus itself.

**`corpus-flow` §9 (domain modeling) — the headline change.** Added
[wiki/glossary.md](wiki/glossary.md): ~28 project-specific terms across content,
reading state, access, offline, notes and design, each with the `_Avoid_`
synonyms it displaces. Only terms Atrium uses in a particular way — general
programming vocabulary was deliberately left out. Grounded in the shared contract
and the wiki rather than invented, so `kind` vs `format`, `progress` vs
`locator`, and *download* vs *runtime cache* now have one name each.

**Writing the glossary surfaced one real vocabulary drift**, filed in
[wiki/open-questions.md](wiki/open-questions.md): the per-user 0..1 value is
`progress` in the wire contract but `fraction` in the offline IndexedDB record.
Glossary names `progress` canonical; the persisted field was **not** renamed
(that needs an IndexedDB migration past v2 for a cosmetic gain), so the call —
migrate, or record it as a deliberate boundary translation — is left open rather
than silently settled.

**`decisions.md`** gained the v0.29.0 recording bar (hard to reverse · surprising
without context · a genuine trade-off) and the "record the *why*" rule. Audited
D1–D32 against it: **no undefended entries** — every row already carries its
rationale, so nothing needed reconstructing.

**`CLAUDE.md`** — glossary + decisions added to the layout; two conventions added
(glossary as naming authority, and the decision bar). Also refreshed the stale
**project one-liner**, which still described "a personal ebook reader" three
briefs after D32 made it a media gallery + Notes.

**`routing.md`** — rebuilt against the v0.29.0 `orchestrate` intent table: new
rows for *audit* (`improve`), *design* (`impeccable` / `design-md-library`),
*docs* (`writing-guidelines`, `diagram-design`), *domain* (corpus-flow §9) and
strict review (`thermo-nuclear-review`); the retired `web-research` /
`performance-analysis` routes are gone (research is now inline and gated). Added
the **knowledge-routing table** (§0b), which this corpus never had, and noted
that no `codegraph` project skill is bootstrapped here. READ/SKIP/SKILLS gained a
notes row and routes glossary terms into dispatched chunks.

Corpus headings and the lint header renamed ebook-reader → Atrium. Stale
`performance-analysis` mentions in `log.md` and `briefs/done/18` were **left
alone** — both are immutable historical records. `bash corpus/lint.sh` passes
(11 wiki pages); catalog regenerated. **Uncommitted — owner controls git.**

## [2026-07-20] follow-ups | Cover reconcile + /atrium deploy rename + Notes page templates

Continued the HANDOFF (`corpus/HANDOFF.md`, retired 2026-08-29) — picked up three of its open follow-ups.

**#1 Stale covers (open-questions):** new startup reconcile `reconcileMissingCovers`
in [library.controller.ts](../apps/api/src/features/library/routes.ts) nulls `cover_path` when
the thumbnail file is gone (stale absolute-path rows from another box), so
`hasCover` reports false and the client renders its fallback tile instead of
firing the doomed cover request that surfaced as `ERR_BLOCKED_BY_ORB`. Fired off
the request path like the metadata backfill; db helpers `listBooksWithCover` /
`clearBookCover` added. The `file_path` half is unchanged (column is NOT NULL).

**#4 Deploy sub-path `/ebook-reader/` → `/atrium/` (D32):** the web app is fully
parameterized on `BASE_PATH` (zero app-code change); the value lives in the
**vps-deploy** repo. Updated `projects/ebook-reader/.env` + `.env.example`
(BASE_PATH, REMOTE_DIR `/var/www/atrium`, PUBLIC_URL, SERVER_DIR `/srv/atrium-api`,
PM2_NAME `atrium-api`), the shared `infrastructure/Caddyfile` client route, and
`deploy.ts` defaults; added a **`teardown`** phase that migrates the old API dir
(preserving the SQLite DB + uploaded library + covers) then removes the old
client dir + pm2 process. localStorage survives (keyed to origin, not path → no
logout); the installed PWA re-scopes to `/atrium/` (re-add to home screen).
**Server cutover not run** (no SSH from the build box): owner runs
`teardown --confirm` then `all`.

**#5 Notes page templates:** blank / ruled / grid page backgrounds (a v1
follow-up from brief 26). New `template` field on `notePageSchema`
(`.default("blank")` → old notes parse cleanly); rendered as an SVG ruling behind
the ink in the scaled viewBox space; per-page selector in the editor toolbar
(undoable). No new deps.

Verified: `@ebook-reader/shared` build, `apps/web` production build + PWA, and
`apps/api` typecheck all clean. **Not live-audited** — the agent-browser /
Chrome-for-Testing path is flaky on this box (see HANDOFF); the template ruling
is deterministic SVG, code-verified only. **Uncommitted — owner controls git.**

## [2026-07-20] build+audit | Atrium rebrand (briefs 24–25) + Notes tab (brief 26)

Promoted the two capture todos into three briefs and built them via orchestrate
(inline — the frontend files are too coupled for subagent-splitting to pay off),
then ran a live 4-breakpoint UI + functionality audit.

**Brief 24 (identity):** wordmark / `<title>` / PWA manifest / README / root
package name / globals.css system header → **Atrium**; arch-mark favicon;
neutral contrast-disc sepia glyph. Internal npm scope `@ebook-reader/*` kept
(documented — renaming = ~40 import churn + native reinstall, zero user value).
**Brief 25 (IA + cards):** `/books` `/music` `/videos` routes (+ `/`→`/books`),
nav tabs, shared `LibraryArea` per kind, retired the in-header type filter;
per-media card shapes (2:3 / square / 16:9) + per-kind fallback glyphs + per-area
grids; Continue strip kind-aware. **Brief 26 (Notes):** shared contract + API
`notes` table/routes (per-user) + `/notes` list & editor with perfect-freehand
vector ink (pen/highlighter/eraser/text, paged, undo/redo, autosave, mobile/
stylus).

**Audit (Playwright, monitor/laptop/tablet/mobile + themes) — PASS.** Caught &
fixed 3 real Notes bugs (tool bar below the fold on desktop; strokes never
committing due to empty `getCoalescedEvents()`; giant-blob ink from
normalized-coord degeneracy) + a redundant empty-area dropzone; hardened
`setPointerCapture`. Verified drawing/erase/text/pages/undo/persist/delete +
per-user isolation; no horizontal overflow at any width; dark theme legible.
Typecheck + build clean across all workspaces. See
`test-plans/TP-06-RESULTS.md` (retired 2026-08-29) and briefs 24–26 in
`briefs/done/`. **Not exercised:** populated music/video cards + playback (no
sample media on the box) — shape logic code-verified only. **Uncommitted —
owner controls git.**

## [2026-07-20] capture | Notes tab todo filed + rebrand name = Atrium

Owner confirmed the rebrand name is **Atrium** (recorded in the rebrand todo's
Acceptance) and requested a new **Notes** feature: open a note, draw + write,
mobile responsive, Samsung Notes-like. Small inline research (Samsung Notes UX;
perfect-freehand + Pointer Events for vector ink; tldraw/Excalidraw ruled out as
heavy/off-brand). Grilled four decisions: **(1)** content = ink + movable typed
text boxes on a page (not full doc-flow); **(2)** engine = vector ink from
scratch (perfect-freehand, self-hosted); **(3)** storage = per-user server-side
(reuses accounts + D30/D31); **(4)** structure = paged notebook (not infinite
canvas). Captured as `todos/notes-tab.md` with an
implementation sketch, the rebrand-nav sequencing dependency, and open questions
(tool set, eraser mode, templates, export, folders, offline). Corpus-only
capture; nothing built. **Uncommitted — owner controls git.**

## [2026-07-20] capture | Rebrand todo filed: ebook-reader → media gallery

Owner asked to switch the app's **name + design** now that briefs 21–23 turned
it into a books+music+video media gallery. Explored the codebase for every
"ebook reader" surface (npm scopes, wordmark, 📖 favicon, PWA manifest,
"Quiet Paper" design system, book-only metaphors, copy) and did a small inline
design-research pass (Plex/Jellyfin per-media card shapes + per-type sections;
2025 multi-media UX best practices). Grilled the owner on four decisions:
**(1)** name direction = warm/curated, media-neutral (exact name still open);
**(2)** design = evolve Quiet Paper, keep the calm, drop book metaphors — not a
Plex-style pivot; **(3)** structure = split into separate Books/Music/Videos
areas (nav, not in-place filter); **(4)** cards = per-media shapes (books 2:3,
music square, video 16:9). Captured as
`todos/rebrand-to-media-gallery.md` — an
epic with a suggested 5-brief split and the exact-name pick as the one blocking
open decision. Nothing built; corpus-only capture. **Uncommitted — owner
controls git.**

## [2026-07-16] design | UI review implementation: hierarchy, conformance, reader immersion

Screenshot-driven UI review (live browser, desktop 1280 + mobile 390, all three
themes, findings cross-checked against wiki/design.md D27 and WCAG 2.2),
published as an artifact, then all three approved tracks implemented.
**Uncommitted — owner controls.**

**Track A — conformance & polish:** new `components/QuietSelect.tsx` (native
select restyled to the design.md bottom-border input; `color-scheme` per theme
in globals.css so UA popups follow dark/sepia) replaces the four unthemed
selects (home Group/Sort, discover Topic/Language). Card titles 2-line-clamp
instead of single-line ellipsis ("The Apot…") in `CoverCard` +
`CatalogResultCard`, with `title=` hover. Lock-screen button: muted
`paper-container` disabled state + Ink-fill pulse while submitting (was
50%-opacity gray). Shelf group counts to full `ink-variant` on a chip (the
70%-opacity value sat below AA at that size); downloads caps label likewise.
EPUB light reading palette retuned to Quiet Paper (`#ffffff→#fcf9f8`,
`#2563eb→#30568b` — the D27 merge change had never reached
`use-epub-theme.ts`). Empty states gained direct actions (Upload an MP3 /
Browse free classics). **Theme is now a persisted preference**
(`ebook-reader:theme`, same pattern as pageMode) — it used to reset to light
on every full load.

**Track B — hierarchy & navigation:** new `components/AppHeader.tsx` (wordmark
home-link / page actions / theme toggle) shared by `/` and `/discover` — the
catalog page previously dropped the shell entirely; it also now calls
`useApplyTheme`. The All/Books/Music/Videos filter + Shelves⇄Stacks toggle
moved out of the header to sit beside "Recent Reads" with Group/Sort (they
scope the shelf, not the app). New `library/ContinueReading.tsx` resume strip
(most recently opened unfinished item within the active type filter — cover,
2-line title, 2px accent progress, whole-card button) leads the page.
`UploadZone` gained a `variant`: **hero** (unchanged full dropzone) only while
the library is empty; otherwise **ambient** — the header's Ink "+ Add to
library" button opens the picker via a `browseRef` handle and a window-level
dragenter raises a full-screen "Drop to add" overlay, so drag-drop capability
survives while upload stops outranking the library. Discover covers render the
typographic `CoverFallback` UNDER the image with a fade-in on load (lazy rows
showed dead gray slabs).

**Track C — reader immersion:** auto-hide chrome REINTRODUCED through the seam
kept for it (`use-auto-hide-chrome.ts`, 3s idle, window activity listeners +
EPUB rendition click/keydown/relocated forwarding, holds via the store's
existing `chromeHoldCount`, toolbar pins while focus is within it, chrome
restored on unmount) — **this reverses the earlier "bars always shown"
decision, per the owner's approval of review finding F7**. `ReaderToolbar`
takes `visible` and regrouped to *navigation | view | position*: TOC + search
moved to the left cluster beside Home (`PdfNavControls`/`EpubNavControls` split
out of the old monolith controls), zoom/settings/mode stay center, page-jump
right. Narrow-bar compaction: "Page" label, Go button, % chip, zoom readout,
and fit-width hide below sm/md so nothing clips at 390px (both were clipping
before — "'age 1 / 21" at 1280, total+Go+% cut off on mobile). EPUB narrow
viewports (≤520px) left-align paragraphs (publisher justify + short lines =
rivers; hyphenation stays on).

**Verified live:** typecheck ×3 clean; desktop light/dark/sepia, discover,
grouped views; mobile 390 home/reader/lock; auto-hide hide+reveal cycle;
go-to-page 120/1020 with real input (an earlier "possible bug" report was a
synthetic-event artifact — the Go button listens on mousedown). Review
artifact: claude.ai/code/artifact/53b5cecf-f076-48df-baef-5ca176d2500e.

**Follow-up 3 (same day — tap zones; supersedes follow-up 2's always-visible
circles on touch):** the floating circles overlapped prose on phones (the
column IS the screen). Researched the convention (Kindle/Books/Kobo: no
persistent nav while reading — invisible tap zones + swipe; and swipe alone
fails WCAG 2.5.1, path-based gestures need a single-pointer alternative),
options artifact claude.ai/code/artifact/ff123472-327d-4d35-b2c0-84fb6057c26c,
owner chose option A. Implemented: `resolveTapZone` in `chrome/swipe.ts`
(outer 30% flips, center toggles); EPUB classifies epub.js-relayed clicks —
`frameElement.getBoundingClientRect().left + clientX` maps the iframe-space
coordinate into the viewport (raw `clientX` spans ALL laid-out columns; the
first cut misread every tap as center) — with link/selection guards and no
overlay elements, so selection is untouched; PDF mirrors it on its content
row. `useChromeToggle` backs the center tap; on coarse pointers the auto-hide
hook stops treating bare taps/moves as "reveal" (a silent page flip must not
pop the toolbar) and `PageNav` circles join the chrome (`pointer-coarse:`
hidden while reading, shown with the toolbar; fine pointers keep them
persistent). Scroll mode: any tap toggles chrome. Verified via touch
emulation: EPUB 118→119→118 and PDF 1→2→1 with chrome staying hidden,
center-tap toggling both ways; typecheck clean.

**Follow-up 2 (same day, owner feedback — mobile page turning):** the paged-
mode flip affordance and touch gestures. ① `PageNav`'s full-height edge bars
(flush to the physical screen edge — unreachable on rounded-corner phones and
colliding with system back gestures) became two floating 44px circular
buttons, vertically centered, translucent (`reader-surface/70` + backdrop
blur so text stays readable underneath) and inset by at least
`env(safe-area-inset-*)`. ② Swipe-to-turn on both readers (paged mode only):
gesture math shared in `chrome/swipe.ts` (≥48px travel, 1.5× horizontal
bias, ≤600ms); EPUB listens on epub.js's relayed `touchstart`/`touchend`
(iframe touches never reach app listeners), PDF on its own content row with a
guard that a zoomed page's horizontal pan never turns pages. ③ Found live
during testing: a rightward swipe with nothing to scroll horizontally
triggered **Chrome's back-navigation overscroll gesture** and yanked the
reader out of the book — fixed with `overscroll-behavior-x: none` on
html/body. ④ Paged PDF turns get a 180ms direction-aware slide-in
(`page-slide-fwd/back` keyframes, motion-safe only); EPUB turns stay instant
(animating transform/opacity on the epub iframe's ancestors caches stale
pixels — the jump-veil comment's constraint). Verified via CDP touch
emulation at 390px: EPUB 118→119→118, PDF 1→2→1, no history hijack;
typecheck clean.

**Follow-up (same day, owner feedback):** the library toolbar controls and
the Discover search. ① `QuietSelect`'s OPEN list is now themed via
`appearance: base-select` + `::picker(select)` (Chromium 135+; Firefox keeps
the color-scheme'd native popup) — paper-raised sheet, hairline border,
paper-container hover/checked fills, accent `::checkmark`; the UA's built-in
`::picker-icon` is hidden (it doubled the component's chevron). Inline select
labels went label-caps to match the segmented controls sharing the row. ② The
All/Books/Music/Videos + Shelves⇄Stacks segments adopt the theme-pill
treatment (`paper-low` container, active segment `paper-raised` + shadow-sm).
③ Discover search: root cause of "search doesn't work" was environmental — a
half-dead API from an interrupted dev-server teardown (a surviving `tsx
watch` supervisor held a broken :3001); one clean instance fixed it, endpoint
verified 200 with results. Two UI hardenings landed anyway: an explicit
Search submit button beside the input (Enter/click commits immediately; the
debounce's `trimmed === q` guard keeps its later tick a no-op), and visible
in-flight feedback ("Searching…" pulse + dimmed held-over grid) since
Gutendex round-trips measured ~7.6 s and `keepPreviousData` otherwise shows a
frozen page.

## [2026-07-16] feature | PWA: installable shell + offline reading (briefs 19–20)

Built via orchestrate → plan-split-dispatch (wave 1 = brief 19 senior; wave 2 =
brief 20 split into a senior core-lib chunk and a junior UI chunk), then a
2-finder scoped review + one senior fix pass, then live browser E2E.
**Uncommitted — owner controls.**

**Brief 19 (shell):** `vite-plugin-pwa@1.3.0`, generateSW, manifest + 4 icon
PNGs, prompt-mode updates (`UpdateToast` via `useRegisterSW`, no
skipWaiting/clientsClaim), precache incl. the pdf.js `.mjs` worker (~3 MB / 34
entries), SWR runtime cache for cover thumbnails only, everything derived from
`BASE_PATH`/`VITE_API_URL` (base normalized to trailing slash; cover pattern
from the URL **origin** to match `coverUrl`'s path-dropping `new URL`).

**Brief 20 (offline reading):** `offline-store.ts` (IndexedDB
`ebook-reader:offline` v2 — `books` metadata / `files` blobs / `progress` local
rows), offline-first open at the `useHydrateBook` seam, `useLibraryList`
cached-rows fallback + `isOffline`, per-cover `OfflineToggle`
(idle/downloading/downloaded/error), offline banner, storage caption,
upload/delete disabled offline, `useReconnectProgressSync` last-write-wins
flush. No convert affordance exists in the library UI (convert is disabled
code in the EPUB reader), so "convert offline state" was N/A.

**Review caught (all fixed):** ① duplicate reconnect PATCHes — unstable
`books` array identity re-fired the flush effect and there was no in-flight
guard; **observed live as 3 identical PATCHes per book**, fixed with memoized
rows + a module-level latch, re-verified at exactly 1. ② single-store IDB
design rewrote/loaded every blob on snapshot refresh/listing (100s of MB with
a few PDFs) → v2 blob/metadata split with a live-exercised v1→v2 migration.
③ resume tiebreak: `snapshotAt` bumped on every refresh could shadow newer
offline progress → only bump on real change + prefer pending local rows.
④ stale `offlineBook` could paint the previous book's title/cover on another
book's opening screen → reset on bookId change. ⑤ icons precached twice →
dropped `includeAssets` overlap (38→34 entries). ⑥ unhandled rejection in the
remove path → error state + invalidate in `finally`.

**E2E (production build via `vite preview` + real API, throwaway seeded user,
removed after):** login → download EPUB (24.6 MB) + PDF → offline reload →
shell from SW, banner, downloaded covers, upload "Requires connection" →
EPUB opens offline, jumps to p.25, offline reload resumes at p.25 (exact CFI)
→ PDF renders offline → reconnect flushes pending progress with a single
PATCH per book → next rebuild surfaced the update toast; Reload activated the
new SW and ran the IDB migration cleanly (both blobs intact). New wiki page:
[wiki/pwa.md](wiki/pwa.md). Typecheck + build clean; no absolute paths in
tracked files (user rule).

## [2026-07-13] change | EPUB scroll mode → continuous manager (+ horizontal-scroll & toolbar-overlap fixes)

Follow-up to the image-collapse fix below, informed by an open-source study of
epub.js/react-reader/foliate-js/Readium/audiobookshelf. Three things shipped:

**1. Scroll mode now uses the continuous manager.** Was `flow: "scrolled-doc"`
(default manager — one isolated section per iframe, no cross-chapter scroll).
Now `manager: "continuous" + flow: "scrolled"`, epub.js's canonical
continuous-scroll pairing (its own `continuous-scrolled.html` example;
react-reader README: "scrolled … works best with 'continuous'"; audiobookshelf
uses the same for manga). Stitches consecutive spine sections into ONE seamless
vertical scroll and preloads the next section off-screen. `EpubReader`:
`flow`/`manager` derived from `isScroll`; `epubOptions={{ flow, manager,
spread:"none" }}`. `key={flow}` remount kept — REQUIRED, epub.js can't swap
managers on a live rendition (#995). Verified live on the 302-page EPUB:
`.epub-container` scrollHeight ~17.6k, 2 section iframes mounted, % tracks
(52→54% on scroll), toggling back to paged restores position + edge bars.

**2. Stray horizontal scrollbar (classic scrollbars).** epub.js's
`.epub-container` scrolls both axes; with classic (space-occupying) scrollbars
the vertical bar shrinks client width while the section view stays full-width →
a few px horizontal overflow → stray horizontal scrollbar (WSL/Linux; invisible
with macOS overlay bars — `scrollbarWidth: 0` in headless, so not reproducible
there). Fix: `globals.css` clips the horizontal axis in scroll mode only —
`[data-reader-flow="scroll"] .epub-container, .epub-view { overflow-x: hidden
!important }` + `overflow-anchor: none` (continuous-manager scroll-jump
mitigation, per audiobookshelf) + `overflow-x: hidden` on `html,body` inside the
iframe (themeRules, scroll-only) to catch fixed-width manga wrappers. Image is
centred/narrower than the column, so nothing visible is cut.

**3. Toolbar overlap with long chapter labels.** The grid bar's right cluster
used `justify-self-end`, which sizes the grid item to its content — a long
chapter label + 3-digit page counter overflowed the track and spilled over the
centre cluster, making the mode-toggle unclickable (`elementFromPoint` = the
label span, not the button). Fix: side tracks `1fr` → `minmax(0,1fr)`, and the
right slot drops `justify-self-end` (defaults to `stretch` → fills its track);
flex `justify-end` right-aligns content, `min-w-0 overflow-hidden` truncates the
chapter label instead of overflowing. Verified at page 159 (chapter label
present): clusters no longer overlap, toggle clickable, label ellipsises.

## [2026-07-13] fix | EPUB scroll mode collapsed image pages to a sliver

Follow-up to the reading-bar change below. User report: "Switch to paged view
doesn't work properly — scroll doesn't appear and it even shrinks." Reproduced
on the real Apothecary Diaries EPUB (a manga, many full-page illustrations): in
scroll mode an **image page collapsed to ~8px** with nothing to scroll (looked
"shrunk"). Root cause is pre-existing but was newly surfaced by the scroll-mode
work: `use-epub-theme.ts` `themeRules` capped `img`/`svg` at **`max-height:
94vh`**. In paged mode that fits a full-page illustration to the single screen;
in `scrolled-doc` `vh` resolves against the section iframe's OWN
(content-driven) height, so it's circular — the iframe starts ~0px → 94vh ≈ 0 →
the image lays out ~0 → the iframe never grows. Proven live: forcing
`max-height:none` on the image grew the body 8px → 1205px.

Fix: `themeRules` takes an `isScroll` flag and **omits the `vh` cap in scroll
mode** (width-capped only, natural aspect, the tall page just scrolls); paged
keeps the cap. `useEpubTheme` subscribes `pageMode` and passes it (added to the
effect deps so a mode flip re-registers the theme with the right rule). The
off-screen page-map `applyStyles` stays paged (default `false`; it's skipped in
scroll mode anyway).

Verified live (real 302-page EPUB, page 4 = illustration): scroll mode iframe
`8px → 1013px`, container `vScroll:true / hScroll:false`, 0 edge bars; toggling
back to paged restores the fit-to-screen illustration + edge bars. Round-trip
paged⇄scroll clean. PDF scroll→paged also re-checked (canvas full size, vertical
scroll present). Typecheck clean.

## [2026-07-13] change | Reading-bar stability + visible page-flip edge bars + scroll-mode axis lock

User report against the floating reader bar: (1) its items shifted as content
changed; (2) scroll mode allowed horizontal scrolling; (3) paged mode had no
visible flip affordance; (4) flips fired from clicking the page body. Fixed
across four files in `apps/web/src/reader`:

- **Bar no longer shifts** — `ReaderToolbar` switched from `flex justify-between`
  to `grid grid-cols-[1fr_auto_1fr]` (left→start, centre→centre, right→end).
  `justify-between` only centres the middle cluster when the two side clusters
  are equal width; ours aren't (Home vs chapter+page+%), so the middle controls
  slid whenever the chapter label or page-digit count changed. The grid pins the
  centre cluster; sides grow into equal side tracks.
- **Visible edge bars** — `PageNav` rewritten from invisible outer-third
  click-zones to two **visible full-height edge bars** (faint `bg-reader-fg/[.03]`
  fill + hairline `border-reader-border/60` inner edge + centred 1.75-stroke
  chevron; `w-9`/`sm:w-12`). Hover deepens; disabled → fades out + non-clickable.
- **Flip only via the bars** — the full-page tap-zones are gone, so clicking the
  page body no longer flips (verified: `elementFromPoint(centre)` = the epub
  iframe / PDF page, not a button). Keyboard arrows kept (`use-page-nav-keys`) —
  user chose "keep keyboard arrows", buttons are the visible primary affordance.
- **No horizontal scroll in scroll mode** — PDF scroll container is
  `overflow-y-auto overflow-x-hidden` and `pageWidth` ignores `zoom` in scroll
  mode (fit-to-column), so a zoomed page can't force a sideways scrollbar. Zoom-
  to-pan stays a paged-mode affordance. EPUB `scrolled-doc` was already clipped
  by the content row's `overflow-hidden`.

Verified live (dev server, `?dev=1` PDF + `?format=epub&dev=1`): typecheck
clean; EPUB paged flip via edge bar works and the centre cluster stayed pinned
as the right cluster grew (`0%`→`100%`); page centre = iframe (no flip on body);
PDF scroll mode after 3 zoom-ins → `scrollWidth == clientWidth`, `overflow-x:
hidden`, zero page-flip buttons, no document horizontal scroll. Conforms to
design.md (theme tokens only, 1.75-stroke icons, soft radii; the toolbar pill
keeps its sanctioned transient-overlay radius). `wiki/reader.md` updated.

## [2026-07-08] decision | Env validated + required at startup (D29, revises D28)

Prompted by a user report: opening the app with empty localStorage never asked
for the platform password. Root cause was working-as-designed — brief 09 (D28)
made `APP_PASSWORD` **opt-in**: unset → API open, no lock screen, only a startup
warning. The dev server was simply running without the var set.

User decided to reverse that: **all `.env` vars are now required and validated
at startup, no defaults** (chose "all vars required" + a single root
`.env.example`). Implemented:
- `apps/api/src/config.ts` rewritten — loads the repo-root `.env` best-effort
  (`process.loadEnvFile`, guarded by `existsSync` so prod can inject via a
  process manager), then validates `PORT`/`HOST`/`APP_PASSWORD`/`MAX_UPLOAD_MB`/
  `CONVERT_TIMEOUT_MS` with a zod schema. Any missing/blank/malformed value →
  clear stderr box + `process.exit(1)`. `APP_PASSWORD` is now typed non-null.
- `apps/web/vite.config.ts` — `envDir` pointed at the repo root (single `.env`
  feeds web too) and throws if `VITE_API_URL` is unset. Dropped the
  `?? "http://localhost:3001"` fallback in `api-client.ts`; `vite-env.d.ts`
  makes `VITE_API_URL` non-optional.
- `apps/api/src/index.ts` — the now-unreachable "API is OPEN" startup warning
  simplified to a confirming log (`isAuthEnabled` kept as defence-in-depth).
- `.env.example` completed (was missing `APP_PASSWORD` + `HOST`); added `zod` to
  `apps/api` deps.

Verified: `node dist/index.js` with `.env` moved aside → exit 1 listing every
missing var; with a valid `.env` → boots + logs "APP_PASSWORD is set". Typecheck
clean ×3. Optional overrides `LIBRARY_DATA_DIR`/`BASE_PATH` stay non-required.
Brief 09 left immutable (records the original opt-in design); D28 clause struck
in decisions.md with a pointer to D29.

## [2026-07-07] done | EPUB accurate book-wide page count (pre-pagination, research option 3)

Replaced the EPUB "Page N/M" counter. It previously used epub.js char-based
`locations` (~1000-char chunks) as the page unit — book-wide but stepped by 2 /
repeated on image pages, and "total" was a chunk count, not pages.

Researched the options (see the summary in-session): per-chapter `displayed`
(resets at boundaries), locations (what we had), and **option 3 — cumulative
per-section rendered-page counts**, the only one that is book-wide + smooth-+1 +
correct-total. Implemented option 3: `reader/epub/epub-page-map.ts` walks every
spine item **on the same rendition the reader uses** (a separate hidden rendition
risks a ±1px width mismatch → boundary jumps, epub.js #274), reads each chapter's
`currentLocation().start.displayed.total`, and builds a prefix sum. Book page =
`offset[section] + displayed.page`. Waits for the column width to settle before
counting (else the total is measured against a transient mount layout and jumps
once). Precompute runs **behind a full loading veil** ("Preparing your book —
counting pages N/M chapters") so the book isn't shown until pages are known;
recomputed (debounced, veil, position preserved) on font size/family/spacing/
margin change and viewport resize. Char `locations` kept for the % rail + seek +
chapter ticks (layout-independent). PDF unchanged (real fixed pages already).

Verified live (Apothecary EPUB): Page 1/242 from the first frame, +1 per turn,
chapter jump to Ch.8 → Page 106/242 (41%). Typecheck ×3 + build clean. Trade-off:
open is slightly slower (one full pre-pagination pass), hidden by the veil.

## [2026-07-07] done | Persistent library + "Quiet Paper" home implemented & verified

Built the feature the decision entry below planned. Three commits: corpus, then
backend, then frontend+integration.

**Backend** (`apps/api`): `better-sqlite3` `books` table + on-disk storage
(`library/<id>.<ext>`, `images/thumbnails/<id>.jpg`, all gitignored). Cover +
metadata extraction (`extract.ts`): EPUB via OPF (EPUB3 cover-image / EPUB2
meta[cover] / first-image fallback, + dc:title/dc:creator); PDF page-1 render
via `pdf-to-img` (bundled pdfjs+canvas, no system deps) → `sharp` 400×600 JPEG.
Routes: POST/GET/`:id/file`/`:id/cover`/PATCH `:id/progress`/DELETE. Shared Zod
`libraryBook` contract. Deps pinned exact (D21).

**Frontend** (`apps/web`): home rebuilt as the library per `wiki/design.md` —
`LibraryHeader` (wordmark + theme toggle), `UploadZone`, `CoverCard` (2:3 cover,
badge, 2px progress bar, typographic fallback, overflow→remove), sort, skeleton,
empty state. `library-api` + React Query hooks; `use-progress-sync` debounced
PATCH. Store gains `loadedBookId`/`progressFraction`. Fonts self-hosted via
`@fontsource` (Playfair Display / Source Serif 4 / Inter — no CDN, D14). Quiet
Paper tokens in `globals.css`, with sepia/dark remaps so the library themes with
the reader.

**Verified live** (Playwright + real arXiv PDF): upload→store+extract, gallery
(real covers + fallback tiles), open→PDF renders, progress persists (page 4/21 →
`progress=0.19`, blue bar on card), delete, sort, light+dark themes. **Bug
found+fixed mid-run:** CORS preflight blocked PATCH (default methods allowlist
omits it) → enumerated methods in `index.ts`. Dark-mode legibility fixed via
theme-variant token remap. Typecheck ×3 + web build clean. See
`test-plans/TP-01-home-upload.md` (retired 2026-08-29).

Not exhaustively verified: sepia theme (spot-checked), EPUB open-to-read with a
real cover-bearing book, refresh-persistence (books persist server-side by
construction; not re-driven in-browser).

## [2026-07-07] decision | Persistent library + "Quiet Paper" design system (reverses D3/D4)

New feature: the home page becomes a **persistent library**. Upload a PDF/EPUB →
it's saved and shows as a **cover card** in a gallery; reopen anytime.

Product-direction change: this **reverses D3** (no persistence) and amends **D4**
(backend was one stateless route). New locked decisions: **D24** persistent
library via SQLite (`better-sqlite3`) in `apps/api`; **D25** thumbnails on disk
(`apps/api/images/thumbnails/`, path in DB) + originals at `apps/api/library/`;
**D26** covers extracted server-side (EPUB OPF cover / PDF page-1 render);
**D27** the merged **[wiki/design.md](wiki/design.md)** ("Quiet Paper") is the
enforced design system. D2 (single-user, no auth) and D9 (reading *position* is
session-only) still hold. Design merged from the Stitch exploration
(`design/stitch_extracted/`) with the existing `--reader-*` reader themes; the
light reading theme's bg/accent were retuned to match the paper surface.
Enforcement wired into [CLAUDE.md](../CLAUDE.md). See design.md conformance
checklist. Implementation follows in the next log entries.

## [2026-07-02] decision | Corpus bootstrapped + full spec ingested

Bootstrapped `corpus/` for the ebook-reader project. Folded the finalized spec
from the grill session into the wiki (overview, architecture, decisions, reader,
conversion, status, open-questions). Filed briefs 01–07 covering the full
implementation plan. See [wiki/overview.md](wiki/overview.md).

## [2026-07-02] decision | Tailwind v4 locked (D20)

Resolved the open Tailwind-version question in favor of **Tailwind v4** (matches
Base UI's documented examples). Removed from open-questions; recorded as D20 in
[wiki/decisions.md](wiki/decisions.md). Build to run all waves autonomously.

## [2026-07-02] done | Brief 01 — monorepo scaffold

npm-workspaces monorepo stood up: `@ebook-reader/{web,api,shared}`. React 19 +
Vite 6, Fastify 5 (`tsx watch`, port 3001, `/health`), shared = zod lib. Verified:
`npm install` clean, `npm run typecheck` passes across all three, shared resolves
in both apps. Deferred: gitignored `shared/dist` needs a build before cold-clone
typecheck. See briefs/done/01-monorepo-scaffold.md.

## [2026-07-02] done | Brief 02 — shared Zod contract

`packages/shared` now the source of truth: `detectFileType`, size guards,
`convertRequestSchema` (EPUB-only), `convertErrorSchema` (`{error, code}` union).
Legacy `SUPPORTED_FORMATS`/`Format` preserved for the apps. Typecheck passes.
See briefs/done/02-shared-zod-contract.md.

## [2026-07-02] decision | Pin exact dependency versions (D21)

User: all deps pinned exact (no `^`/`~`), latest stable. Retrofitted root +
`packages/shared` to installed versions (concurrently 9.2.3, typescript 5.9.3,
zod 3.25.76). In-flight briefs 03/04 told to pin what they add. Recorded as D21.

## [2026-07-02] done | Brief 03 — backend /convert route

Stateless Fastify `POST /convert` (config/calibre/temp-files/convert-route modules).
Validates via shared schemas, spawns `ebook-convert` with 60s timeout, streams PDF
as attachment, cleans temp in `finally`. Error→HTTP mapping wired to shared
`convertErrorSchema`. Deps pinned (`@fastify/cors 11.2.0`, `@fastify/multipart 10.0.0`),
`fastify` pinned to 5.9.0. Verified except live conversion (Calibre absent on dev box).
See briefs/done/03-backend-convert-route.md.

## [2026-07-02] done | Brief 04 — frontend shell

Vite+React shell: code-based TanStack Router (`/`, `/read`), Query provider,
Zustand reader store, Tailwind v4 (theme tokens), Base UI Dialog proven, api
client reading `VITE_API_URL`. Base UI package confirmed `@base-ui/react@1.6.0`
(D22). All web deps pinned exact; Node pinned ≥22 / `.nvmrc` 22.23.1 (D23).
Wave 3 complete. See briefs/done/04-frontend-shell.md.

## [2026-07-02] done | Brief 05 — smart uploader + convert flow

`/` dropzone classifies via shared `detectFileType`; PDF → `/read?format=pdf`,
EPUB → Read | Convert fork. Convert `useMutation` → Download + Go back; shared
`convertErrorSchema` mapped to friendly messages. File handed to reader via
additive Zustand `loadedFile`/`loadedFormat`. No deps added. Verified typecheck +
build + live API contract. See briefs/done/05-uploader-and-convert-flow.md.

## [2026-07-02] done | Brief 06 — PDF reader + shared chrome (crux)

Format-agnostic shared chrome in `reader/chrome/` with a slot-based
format-adaptive toolbar seam (`formatControls`) for brief 07 to reuse. react-pdf
+ bundled PDF.js worker (Vite `?url`), TextLayer on. PDF TOC only when outline
exists (resolves open Q). Invert-dark for fixed layout. Deps pinned `react-pdf
10.4.1` + `pdfjs-dist 5.4.296`. Store additive `zoom`. Verified typecheck + build
+ pdfjs Node validation; not pixel-verified (no headless browser). Wave 4 complete.
See briefs/done/06-pdf-reader.md.

## [2026-07-02] done | Brief 07 — EPUB reader + shared search (final brief)

react-reader EPUB reader in `reader/epub/`, reusing the shared chrome via the
`formatControls` seam (no forks). Full light/sepia/dark applied to the epub.js
rendition (real reflow theming). TOC from `book.navigation.toc`. Shared
`SearchPanel` with providers for both formats: EPUB spine walk + PDF
search-on-demand (resolves the last open Q). Deps pinned `react-reader 2.0.15`,
`epubjs 0.3.93`, `react-swipeable 7.0.2`; no epubjs/Vite polyfill needed. Verified
typecheck ×3 + Vite build (599 modules). **All 7 briefs done — build complete.**
Remaining gaps are dev-machine only: Calibre absent (live conversion untested) +
no headless browser (readers not pixel-verified). See
briefs/done/07-epub-reader-and-search.md.

## [2026-07-02] verify+fix | Full browser test run (Playwright) + UI audit — both verification gaps closed

First live run of the whole app against real files (arXiv PDF; a real 24MB
commercial EPUB) with Playwright MCP + Calibre 5.37 on host. Test practice
scaffolded: plans in `corpus/test-plans/` (TP-01…TP-05 + RESULTS.md), run hub in
`playwright/` (gitignored per owner request, incl. screenshots). All five plans
PASS after a verify→fix loop. Big catches: EPUB reader rendered **blank** on
real-world books (EPUB3 nav hrefs relative to a subdirectory nav doc don't
resolve in the epub.js spine → "No Section Found"; fixed with a spine-href
resolver + `location={cfi ?? 0}`); no way back home from either reader (new
shared `HomeButton`); auto-hide chrome hid under the open popover/cursor and
never revealed over the EPUB iframe (chrome-hold + rendition event forwarding);
search jumps now highlight the match (PDF `<mark>` via customTextRenderer, EPUB
`annotations.highlight`); fresh-checkout `npm run dev` failed until shared is
built (dev script now builds it); live conversion worked only with
`PYTHONNOUSERSITE=1` (host pip lxml vs distro Calibre — API now sets it;
verified 200 + valid 28MB PDF in ~6s). UI audit fixes: toolbar wraps at mobile,
EPUB progress shows a single % chip, favicon, contrast bump. Typecheck ×3
clean. Full detail: `test-plans/RESULTS.md` (retired 2026-08-29).

## [2026-07-02] build | "Quiet paper" EPUB reader redesign + one-step upload flow

Designed via impeccable shape (brief confirmed by owner: quiet-paper feel,
single centered column, all four priority areas). Reader changes: measure-capped
centered column (`spread: none`, max-w-2xl, `relative` anchor is load-bearing);
running header (book title / current chapter) + scrubbable bottom progress rail
with chapter ticks + hover tooltip (locations-space, exact alignment with fill);
footer chapter·% button opens the TOC scrolled to the current chapter
(highlight + dot); "Aa" settings panel (theme swatches as miniature pages, font
specimens, A−/A+ steppers); search panel groups results by chapter and bolds
the query; skeleton-page loading; jump crossfade as an overlay veil; hyphenation
+ centered/fitted cover images; unified 1.75 icon strokes; quieter edge arrows
(pointer-fine only). Toolbar wrapper is pointer-events-none so the rail under
it stays scrubbable. **Flow collapsed (owner request): upload → read directly
for both formats — the EPUB fork screen is gone; "Download as PDF" is now a
secondary toolbar button in the EPUB reader (spinner while converting, transient
error notice). PRODUCT.md added (impeccable init).** Verified live with the
real book: column/rail/TOC/search/Aa/download all exercised; themes proven
correct via print-pipeline render (viewport screenshots in this WSL headless
env can serve stale composited frames for pages hosting huge epub iframes — a
capture artifact, not a product bug; settings changes also re-render the
current section as belt-and-suspenders). PDF reader regression-checked.
Typecheck + build clean.

## [2026-07-07] done | Brief 08 — draggable progress rail, shared by both readers

The EPUB-only `ProgressRail` moved to `reader/chrome/` and gained pointer-capture
drag: the fill + chapter tooltip preview the grab position live; the seek commits
once on release (no per-move rendition thrash); touch scrubs without scrolling;
pointer-cancel aborts cleanly. The PDF reader now mounts the same rail (page-based
percent, ticks from top-level outline entries, page-number tooltip) — it previously
had no rail at all. Scope widened from the source todo to both formats (owner call).
Verified headless-Playwright against both fixtures: 10/10 drag/click/tooltip checks,
zero console errors; typecheck clean ×3. See
briefs/done/08-draggable-progress-rail.md,
[wiki/reader.md](wiki/reader.md). Env note: the library DB rows from the old
`/home/<user>` checkout point at dead absolute paths (500s on file/cover) —
pre-existing, worked around by re-uploading fixtures; filed as an open question.

## [2026-07-07] done | Brief 09 — platform password (D28, revises D2)

The whole platform now gates behind one shared password (`APP_PASSWORD` env on
the API; unset → auth off + loud startup warning, dev stays frictionless).
API-enforced `onRequest` guard (allowlist: login/status/health/OPTIONS);
stateless token = `sha256hex(password)` accepted as `Authorization: Bearer` or
`?token=` (cover `<img>`s); web stores it in `localStorage`, shows a Quiet-Paper
lock screen (gate in `root-layout.tsx`), and re-locks on any non-login 401.
Built via plan-split-dispatch (haiku contract / opus API / sonnet web); two
sonnet review finders caught three real issues, all fixed: token redacted from
request logs, duplicate `?token=` no longer 500s (clean 401), React Query stops
retrying 401s. Verified end-to-end headless: 10/10 with auth on, disabled mode
clean, zero unexpected console errors, typecheck ×3. See
briefs/done/09-platform-password.md,
[wiki/decisions.md](wiki/decisions.md) D28.

## [2026-07-07] done | Brief 10 — loading feedback: instant open + download progress

Probing the live deployment confirmed the todo: clicking a cover froze the
library for the whole file transfer (24MB EPUB) with only a subtle card dim,
and a failed download showed nothing (`try/finally`, no `catch`). Now the click
navigates instantly; `useHydrateBook` is the single download path (click +
refresh) and streams with byte progress against the row's `sizeBytes` (the
server sends no Content-Length); `/read` shows an opening screen (cover,
Playfair title, determinate accent bar, %) and an error state with "Try again"
+ back-to-library. Verified on a CDP-throttled network: opening screen in
~65ms, bar advances, error path + retry recover; typecheck ×3. See
briefs/done/10-loading-feedback.md.
Out of scope: the live host's ~3s first-HTML latency (server-side). Owner
instruction mid-brief: the VPS address never goes into git, and nothing is
committed until they say so.

## [2026-07-13] todo | Briefs 11–14 filed — reader UX + a bug

Filed four reader briefs from user requests (all in `briefs/todo/`, not started):
11 — paged⇄scroll mode toggle (store
flag + PDF multi-page render + EPUB `flow: scrolled-doc`),
12 — bottom-bar clustering (move PDF's
settings gear out of the right cluster so PDF matches EPUB's home/actions/page
layout; the `ReaderToolbar` shell already does justify-between),
13 — page-input digit bug (root cause
found: `PageJumpInput` calls `.select()` in a `[draft]` effect, so every
keystroke re-selects and the next digit replaces — typing "12" lands "2";
shared control, affects PDF too), and
14 — PDF/EPUB visual parity (give PDF
the EPUB running-header + column/background frame; must conform to design.md D27).

## [2026-07-13] maintenance | DB seeded with two user accounts

Inserted users **teo** and **alex** directly into `apps/api/data/library.db`
(reusing the app's scrypt `hashPassword` + `upsertUser`; no `seed.ts` written per
owner request). Confirms the code now uses per-user accounts, not the shared
`APP_PASSWORD` — see the drift note below.

## [2026-07-13] ingest | Performance benchmark (bundle + code) → briefs 15–18

Ran a performance pass ("use personal skills"). The `performance-analysis` skill
needs Chrome DevTools MCP (not registered here) and the app is auth-gated, so
live CWV/traces weren't possible; measured what was: a production `vite build`
and a code audit of the reader hot paths. Findings (measured):
- **Entry JS = 1,418.94 kB (gzip 434 kB), one monolithic chunk** — `read.tsx`
  statically imports BOTH readers, so pdf.js + epub.js ship to every user. Vite
  warns on the >500 kB chunk. → brief 15.
- **pdf.worker.min = 1,046 kB** (already on-demand — fine).
- **Fonts = 920 KB** (412 KB woff2 + 508 KB legacy woff; cyrillic/greek/vietnamese
  subsets for an English-first app). → brief 17.
- **EPUB open parses the file twice** (react-reader buffer + a throwaway `Book`
  for the off-screen page-map walk) plus `locations.generate(1000)`, eagerly on
  every open. → brief 16.
- Filed brief 18 to stand up the live
  CWV/trace measurement the pass couldn't run, so 15–17 can be ranked by measured
  user time, not payload alone.

## [2026-07-13] maintenance | Corpus structure upgraded to personal-skills v0.20.0 conventions

Added `summary:`+`updated:` frontmatter to all 8 wiki pages; wrote `corpus/lint.sh`
(frontmatter / relative-link / page-size checks + `--index` catalog generator);
`index.md`'s wiki catalog is now generated; added the retrieval budget + lint rule
to `CLAUDE.md`; restored `briefs/todo` + `briefs/superseded` dirs and fixed 4
broken links the linter caught. Also documented this project's `test-plans/` layer
in the `corpus-flow` skill source. `bash corpus/lint.sh` passes.

## [2026-07-13] incident | Corpus content drift vs. code (auth / reading progress) — UNRESOLVED

Per-user accounts + per-user reading progress landed in code (commits `7caaa42`,
`207cf7b`; `users`/`sessions`/`reading_progress` in `apps/api/src/db.ts`;
`config.ts` no longer requires `APP_PASSWORD`), but the wiki still describes the
shared-password model (`decisions.md` D28/D29, and D2/D9 stances). No prior log
entry recorded the change. Flagged in `CLAUDE.md` + `status.md`; needs an explicit
decisions reconciliation (new D-entry + wiki update) rather than a quiet rewrite.

## [2026-07-13] done | Briefs 11–18 built via orchestrate → plan-split-dispatch (6 waves)

Built the whole reader backlog with the model-routed subagent orchestrator
(controller opus; sonnet for mechanical chunks, opus for design/perf). Waves:
1 (parallel) 13‖15‖17, then serial 12 → 14 → 11 (shared reader files), then 18
(measure) → 16 (optimize). Every wave passed a controller verify gate (typecheck
+ build). All briefs moved to `briefs/done/` with per-brief outcome notes.

**What shipped:**
- **11** paged⇄scroll toggle (`pageMode` store field; PDF windowed multi-page +
  IntersectionObserver; EPUB `flow: scrolled-doc`).
- **12** PDF bottom bar clustered like EPUB (settings gear → middle; right = page/%).
- **13** page-jump digit bug fixed (select-all only on focus transition).
- **14** shared `ReaderHeader`; PDF adopts EPUB's 3-row grid frame.
- **15** readers code-split — **entry JS 1,418.94 kB → ~407 kB (gzip 434 → 123 kB)**.
- **16** EPUB open-cost caching (locations + page-map) — **same-book re-open
  locations 4711→66 ms, page-map 2814→376 ms**; cold unchanged.
- **17** font payload **920 KB → 544 KB** (per-subset imports).
- **18** live perf benchmark harness + `wiki/performance.md` baseline.

**Review + fixes (scoped 3-finder review → 1 opus fix pass):** eight findings
fixed, incl. two real bugs — PageNav tap-zones stayed live in scroll mode (both
readers), and deep-page scroll-mode resume was corrupted by late page-aspect
reflow — plus EPUB cache-key collision (added `lastModified`), sub-pixel stale
page-map key, a `locations.generate` cancellation guard, a chunk-load
`ReaderChunkErrorBoundary`, and removal of the dead `layoutMode` store field.
Final typecheck + build clean; readers still split. See
[wiki/reader.md](wiki/reader.md), [wiki/performance.md](wiki/performance.md).
Nothing committed — owner controls.

Follow-ups noted (not filed): `/file` served no-cache so the 24 MB EPUB
re-downloads every open (server-side caching); a durable IndexedDB locations
cache for first-open-after-reload; dropping legacy `.woff` (needs `sass`).

## [2026-07-13] decision | Corpus reconciled with per-user auth + reading progress (D30, D31)

Resolved the flagged content drift: the per-user work that shipped in code on
2026-07-08 (commits `7caaa42` per-user accounts, `207cf7b` per-user reading
progress) is now recorded as locked decisions. **D30** — per-user accounts
(operator-seeded, scrypt-hashed, opaque `sessions`, always-on `onRequest` guard;
`APP_PASSWORD` removed) replaces the shared platform password, revising D2/D28/D29.
**D31** — per-user reading progress + exact resume position (`reading_progress`
table) revises D9's "position is session-only" and the legacy global
`books.progress` column. Verified against `apps/api/src/{auth,db,password,config}.ts`.
Marked D2/D9/D28/D29 revised; updated `overview.md`, `architecture.md` (tables +
auth flow + backend stack), and `CLAUDE.md` (one-liner, dropped the drift box).
Also fixed a duplicated line in `open-questions.md`. `bash corpus/lint.sh` passes.
The library remains shared across users (no per-book ownership).

## [2026-07-16] todo | Brief 21 filed — group the library by metadata

Captured `todos/group-library-by-metadata.md`
(with inline web research: EPUB OPF `dc:subject` + `calibre:series` /
`belongs-to-collection` series conventions; PDF Info dict is best-effort only),
grilled the owner, and promoted it to
briefs/done/21-group-library-by-metadata.md.
Locked in the grill: group keys author + series + subject, section-headers-only
UX, PDFs best-effort → "Unknown" group, multi-valued fields use first value
only. Extraction extends the native OPF parse in `extract.ts` (no Calibre
shell-out); existing rows get a one-time backfill. Not started.

## [2026-07-16] decision | Brief 21 display treatment: a shelf per group

Rendered four Quiet Paper mockups of the grouped gallery as an artifact
("Brief 21 — Group display options": chapter-head rules, shelf per group,
margin index, collapsible groups — same fake library in each, real
Playfair/Inter tokens). Owner picked **B — a shelf per group**: caps label +
count over one horizontal row of covers on a hairline plank, horizontal
overflow scroll, Unknown shelf last. Brief 21's UI step + acceptance updated
(it's still in `todo/`, so mutable); drill-in filtering stays out of scope per
the original grill.

## [2026-07-16] decision | Brief 21 finalized — Shelves ⇄ Stacks behind a View toggle

Second design artifact ("Brief 21 — Library view toggle", interactive Quiet
Paper demo) approved: the grouped library gets a two-segment **View** control
(Shelves | Stacks) in the header, visible only while Group by ≠ None. Shelves
(option B) stays the default browse view; Stacks is the drill-in exploration E
(fanned stack index → filtered group page via `/library?g=<key>`, browser-Back
safe). Preference persists to localStorage like paged⇄scroll. Brief 21's UI
step + acceptance rewritten to the final spec; still pure-client on top of the
brief's metadata fields — no extra backend work. Ready to build.

## [2026-07-16] maintenance | Closed two stale todos; captured in-app catalog download

Closed `todos/draggable-reading-progress-bar.md` (shipped in brief 08) and
`todos/add-platform-password.md` (obsolete — D30 per-user accounts replaced
the shared password) at the owner's direction. Captured a new todo,
`todos/in-app-catalog-download.md`:
Foliate-style in-app download from free/legal catalogs, with inline research —
OPDS is the standard; Project Gutenberg via Gutendex is the v1 pick (respect
the PG robot policy, cache catalog queries, download EPUBs through the
existing upload pipeline server-side); Standard Ebooks quality is great but
its full feeds are patron-gated; Internet Archive lending ruled out.

## [2026-07-16] todo | Brief 22 filed — Gutenberg discover page

Grilled and promoted `todos/in-app-catalog-download.md`
to briefs/done/22-gutenberg-discover.md.
Locked: v1 = Project Gutenberg via the public Gutendex instance (server-side
TTL cache, PG robot policy honored); a dedicated `/discover` page with search +
popular landing + topic/language browse, built on the existing TanStack
Router (code-based tree, Zod search schema) + TanStack Query (import mutation
invalidates the library query); imports run through the existing upload
pipeline and land as normal library cards with `source`/`source_id`
provenance; duplicates get an "In library" badge, reimport allowed. Noted
schema-migration coordination with unbuilt Brief 21 (disjoint columns).
Not started.

## [2026-07-16] todo | Brief 23 filed — media library (music + video)

Grilled and filed briefs/done/23-media-library.md
directly from an owner request (no source todo): the library also holds
**mp3 audio and MP4/WebM video**, uploaded and played in-app. Locked: one
gallery with a persisted type filter (no separate routes); browser-native
formats only — no transcoding and **no ffmpeg** (video cards use the
typographic tile; metadata via the pure-JS `music-metadata` package, with
artist/album mapped onto the existing author/series columns so grouping just
works); full D31 progress parity (per-user resume, seconds-offset locator);
`GET /library/:id/file` gains HTTP Range support (206) for scrubbing —
Safari requires it. Offline downloads stay books-only for v1. Inline research:
MDN codec guide + caniuse (H.264/WebM are the native baseline, HEVC/MKV are
not), music-metadata (ID3 + cover art + duration, mp4/webm best-effort),
range-request serving patterns. Noted three-way schema-migration coordination
with unbuilt briefs 21/22 (disjoint columns). Not started.

## [2026-07-16] done | Briefs 21 + 22 — grouped library and Gutenberg discover shipped

Built via orchestrate → plan-split-dispatch in two waves (21 backend → 21
frontend → gate → 22 backend → 22 frontend → gate), 3 opus + 1 sonnet chunks.
Brief 21: series/subjects extraction + migration + backfill, grouped gallery
with the Shelves ⇄ Stacks toggle (`?g` drill-in, localStorage prefs). Brief 22:
`/discover` page over an API-side Gutendex proxy (TTL cache) importing EPUBs
through the existing pipeline with provenance fields. Scoped review (3 finders:
integration/backend/frontend) surfaced 7 real findings — attribute-order OPF
meta parsing, EPUB3 refines fragility, mirror sub-path loss in
GUTENDEX_BASE_URL, numeric XML entities, StackIndex fallback drift, case-split
group buckets, history spam from debounced search — all fixed and re-gated.
Verified: typecheck + build green ×3 gates; live API E2E on a scratch data dir
(seeded user, popular/search proxied, cache hit 167ms→8ms, book #55 imported
in 3.5s with cover + 14 subjects, file/cover streamed, typed 400/404 errors).
Briefs moved to done/ with outcome notes; status.md + architecture.md updated.
**Uncommitted — owner controls git.** Brief 23 (media-library, owner-filed)
remains in todo/.

## [2026-07-16] done | Brief 23 — media library (music + video) shipped

One library, type filter: mp3/mp4/webm join pdf/epub. Backend: widened
formats + MIME tables, `kind`/`duration_seconds` columns, `music-metadata`
(pinned 11.14.0) extraction (ID3 → artist/album/track/genre map onto brief
21's columns, square 400×400 art), HTTP Range on the file route (206/416,
ETag preserved). Frontend: lazy AudioPlayer/VideoPlayer with `?token=` src,
resume-at-locator + throttled progress PATCH (D31 parity); All/Books/Music/
Videos filter persisted and applied before grouping; per-kind cards; UploadZone
widened; offline stays books-only. Review caught 5 real bugs (incl. lost
final-position flush and stale-format misrouting) — fixed. Live E2E with real
CC0 media on a scratch DB; typecheck + build green. See
briefs/done/23-media-library.md.
**Uncommitted — owner controls git.**

## [2026-09-06] change | atrium moves to Ward: all of its own auth deleted, profiles re-keyed onto subjects

**D53.** Atrium authenticates nobody now. Deleted outright: `users`, `sessions`,
`password.ts`, the whole `modules/auth/` tree, `scripts/seed.ts`,
`GET /auth/status`, `POST /auth/login`, and `packages/shared/src/auth.ts`.
Identity is Ward's — a `ward_session` cookie at `Path=/` on the shared origin,
verified locally against Ward's JWKS (EdDSA, algorithm **pinned as a literal**,
never read from the token header) and then introspected for liveness with a
30-second cache.

**Atrium hand-writes its Ward client** in `apps/api/src/modules/ward/` rather
than importing a shared package — the estate decided against one, because these
repos are separate checkouts that vps-deploy `npm ci`s independently and no
build resolves a workspace package from another repo. The contract all five
apps implement is `wzd_auth/corpus/wiki/integrating.md`; `wzd_auth/client/` is
the tested reference this was adapted from.

**The guard grew a third outcome and it is the interesting one.** 401 is no
session; **403 is a live Ward session holding no `atrium` grant**, which must
not redirect to login — the person is already signed in, signing in again
changes nothing, and only a superuser issuing a grant resolves it, so a redirect
would be a loop that looks like a broken password. 503 is Ward unreachable or
atrium's own app key refused; it fails closed and is deliberately never
reported as "signed out", for the same reason — a login page served by a service
that is down cannot help.

**`?token=` is gone, and that is the concrete payoff of the one-origin
topology.** It existed only because cover `<img>` and `<audio>`/`<video>` tags
cannot send an `Authorization` header. A `Path=/` cookie is sent on those
requests automatically, so `coverUrl`, `mediaFileUrl`, `getAuthToken` and
`app.ts`'s `?token=` log-redaction serialiser were all deleted together. No
session token appears in any URL, browser history or request log any more.

**Profiles survived untouched, which was the point of the re-key.**
`reading_progress`, `notes` and the LaTeX projects all hang off `profile_id`,
so changing what a profile *belongs to* left every one of those rows correctly
attached — one column at the top of the chain moved and nothing below it did.
Two consequences needed real thought:

- **The active profile had nowhere to live.** It was `sessions.active_profile_id`
  and there is no sessions table. It moved to `profile_selections (subject, sid)`,
  keyed on the access token's **refresh-family claim** — one browser, one
  sign-in — which reproduces per-device switching exactly. A per-account column
  would have silently lost that: switching to "Kids" on the laptop would have
  switched the phone.
- **"Every account has a profile" could no longer be swept for.** It ran over
  `users` at boot, and atrium cannot enumerate Ward's accounts — Ward answers
  who *this request* is, never who exists. It is now a lazy per-subject
  provision called by the guard, which is a better fit anyway: the moment
  somebody becomes able to use atrium is a superuser issuing a grant in Ward's
  console, an event atrium is never told about, so their first request is the
  only thing it can observe.

**The web client lost its login form**, not just its token. `lib/auth.ts` keeps
the profile half and drops the credential half entirely; `LockScreen.tsx`
became `AuthGate.tsx`, which redirects rather than prompting. `apiFetch` sends
`credentials: "include"` — required, and easy to lose: the web client talks to
the API through `VITE_API_URL`, which is cross-origin in development even though
it is same-origin in the deployed estate, so without it every dev request would
401 while production worked.

**This migration destroys every atrium account**, by the estate's decision — a
full prune rather than a mapping invented at cutover. The cascade takes profiles
and everything under them. `20260906000000-ward-cutover.ts` has no meaningful
`down` and says so. **Take a database copy before running it.**

Typecheck clean across all workspaces; 647 tests pass (the typeset package's —
the API has no suite). Nothing has been run against a real browser or a deployed
Ward.

## [2026-09-06] done | A documentation site at `/atrium/docs`, rendering the corpus rather than restating it

`apps/docs` — Astro + Starlight, built by `npm run docs -w @ebook-reader/docs-site`
and deployed at the estate's new `/<project>/docs` convention.

**Deliberately thin on authored prose.** Atrium's corpus is eighteen maintained
wiki pages and they are good, so the site *renders* them — `sync-corpus.mjs`
writes all nineteen (wiki + log) into the content tree on every build, gitignored
and banner-marked so nobody edits the copy. Only three pages are authored, and
only because the corpus lacks them: an orientation page, the **HTTP route table**
(module by module, with the app-wide guard and the CORS-method trap that only
fails in a browser), and the **data model** (the tables, profile scoping in SQL,
and what the Ward cutover removed — including why there must not be a `users`
table).

**Reference is generated, not written.** TypeDoc over the two published packages,
`@ebook-reader/shared` and `@ebook-reader/typeset`, so the contracts `web` and
`api` compile against cannot drift from the docs.

**Two archify diagrams**, compiled from typed JSON in `apps/docs/diagrams/` and
validated before they ship: the workspace/storage architecture with the Ward
boundary, and the upload→store→read data flow with its two branches (conversion
producing a *linked* row, and what a profile actually scopes).

**The docs wear Reading Room.** Palette, the Newsreader/Archivo split and the
"accent means state only, the solid control is ink" rule are taken from
`wiki/design.md` (D33), with fonts self-hosted from the same `@fontsource`
packages `apps/web` uses. The light/dark toggle is **kept** — unlike Ward's docs,
which are light-only — because atrium is a three-theme reading app and
documentation for a reading surface that offered no choice would contradict what
it documents. Sepia is not offered: it is a reading-surface theme, and this is
chrome.

Typecheck clean, 647 tests pass, `apps/docs` added under the existing `apps/*`
workspace glob with a `docs` script rather than a `build` script so
`npm run build --workspaces` is unaffected.

## [2026-09-27] done | Brief 53 — storage roots and `.env` resolve from the API package again

`config.ts` now finds `API_ROOT` by walking up to the first `package.json` named
`@ebook-reader/api` instead of counting `..`, so brief 52's move into `common/`
can no longer shift the roots, and a move that leaves the package behind fails at
import with a message naming where it looked. Printed rather than booted, per the
brief: from `src` under tsx and from the built `dist`, with a clean environment,
`.env` is `<repo>/.env` and loaded, and all five roots are `apps/api/<root>`. A
copy of the module outside the package refuses to load. The "API ready" line now
names all five roots and the `.env` path. `initDatabase` refuses to create a
database beside a non-empty library or thumbnails directory, naming every resolved
root: checked on a scratch base (absent database plus one file → exit 1, no
database written; all empty → boots). Brief 63's harness has not landed, so there
is no pinning test yet. Typecheck clean, 647 tests pass.

**Before deploying this:** per the brief, check whether production ran a build
after `0cf1e7f`. If it did, the container may hold rows and uploads under
`/app/apps/api/dist/{data,library,images}` that exist nowhere else; copy them out
first, because this fix points the API back at the bind-mounted library.

## [2026-09-27] decision | D54 — development runs on one origin; brief 65 mostly lands

Owner's call, made for every Ward app at once: option A. D14 is revised and D54
records why. The web dev server serves the app under `/atrium/` (`BASE_PATH`),
proxies `/atrium-api` to the API with the prefix stripped, and proxies `/ward` and
`/ward-api` to `WARD_PUBLIC_ORIGIN`, the local Ward container in
`wzd_auth/infrastructure/local`, whose `seed.mjs` registers atrium, grants the
owner account and writes `WARD_APP_KEY`. `VITE_API_URL` is
`http://localhost:5173/atrium-api` in `.env.example`. The proxy rewrites `Origin`
to Ward's only for requests from a page on the dev server, which is what lets
Ward's same-origin check on `/refresh` and `/logout` pass. `api-client.ts`'s
comment now says `credentials: "include"` is necessary but not sufficient, and
the README has a local-run section.

Verified in a headless browser against the local Ward on scratch storage roots:
`/atrium/` sent a signed-out visitor to `localhost:5173/ward/login?next=/atrium/`,
signing in came back to the profile picker and then the library; with the atrium
grant revoked the page said the account has no access, with no loop; with Ward
stopped the API answered 503 `IDENTITY_UNAVAILABLE` once the 30-second cache ran
out. A production-env build still carries the absolute production URL for `/atrium-api` and the
relative `/ward/login?next=`, with no `localhost` anywhere in `dist`.

**Brief 65 stays in `todo/`** for two things: CORS still reflects any origin
(narrowing it to an allowlist is a production change nobody asked for yet), and
with Ward down the page sits on "Loading…" instead of an unavailable state,
because the gate resolves an outage as unlocked and the profile picker then waits
for profiles that cannot load. That second one is brief 61's territory.

Found on the way, not atrium's: Ward's own Sign out does nothing in a browser.
`/logout` clears cookies only when it is handed the refresh token, and
`ward_refresh` is scoped to `/ward-api/refresh`, so the browser never sends it
there. Reported to the owner.

## [2026-10-03] done | Brief 63 — `apps/api` has a test harness that cannot touch the real library

Taken before brief 54, so that 54 and the sweep's other API fixes can each land with a regression test, as 63 asks. `npm run test -w @ebook-reader/api` is `node --import tsx --import ./test/setup.ts --test 'test/**/*.test.ts'`, one process per file.

- **`test/setup.ts`** points all five roots at a fresh temp directory, sets `config.ts`'s required env, imports `config.ts`, and throws unless every resolved root is inside that directory. `process.loadEnvFile` never overrides a variable already set, so the repo `.env` cannot pull a root back. With `THUMBNAILS_DIR` deleted from a copy of the setup, the run refused: `THUMBNAILS_DIR = …/apps/api/images/thumbnails`, 0 pass, exit 1. Cleanup is registered before the assertion, so a refused run leaves no temp directory either.
- **`test/fake-ward.ts`** scripts `WardClient.authenticate`, so the real guard's mapping is what gets tested. `buildApp({ wardClient })` is the only production change.
- **Suite (18):**
  - guard: no cookie 401, `WardUnavailableError` 503 `IDENTITY_UNAVAILABLE`, prm-only grant 403 `NO_ATRIUM_GRANT`, granted 200, `/health` open;
  - first contact: one `Default` profile, and five concurrent first requests give five 200s and one profile;
  - scoping: another subject's note, folder and LaTeX project all 404;
  - library: a pdf-lib fixture uploads (file and cover in the scratch roots), lists, serves 200/206 (`bytes=0-99`, 100 bytes)/416, deletes 204 with file and thumbnail gone;
  - migrations: twice, and `PRAGMA foreign_key_check` is empty.
- **One trap, recorded in api-layering.md:** without closing the knex pool, each test process stays alive and the run hangs. `buildTestApp()` returns `close()`.

The real storage directories (`data` 6 files, `library` 9, `images` 7, `latex` 1, `versions` 0) hashed identically by path, size and mtime before and after a run. Root `npm run test` runs typeset (647) and API (18). Typecheck now covers `test/`, typecheck and build are clean, and `dist` holds no test files.

Regression tests among briefs 53–62: none yet, since each is that brief's own job. Still needed: 53 (roots resolve from the package), 54 (compile on a post-cutover schema), 55–58, 60 (cutover prunes), 61 (Ward outage 503), 62. Brief 54 is next and adds its own.

## [2026-10-03] done | Brief 54 — LaTeX compile, publish and cancel work again after the Ward cutover

`getRunningLatexCompile` still joined on `profiles.user_id`, which the cutover migration replaced with `subject`, so all three LaTeX write routes were 500s on any migrated database. Now `.where("p.subject", subject)`, and the misleading `userId` naming is `subject` throughout the compile service, model and cancel route. The first regression test on brief 63's harness, `test/latex-compile.test.ts`, covers it:
- compile 200 `ready`, publish OK, cancel 200;
- a second profile of the same subject blocked with 409 while one project is `running`;
- another subject not blocked.

All three fail without the fix, with the exact `no such column: p.user_id`.

That failure's 500 body carried the **full SQL, bound subject included**: atrium has no error handler, and Fastify's default echoes the message. Filed as brief 73.

## [2026-10-03] done | Brief 55 — the container persists all five storage roots and names them itself

The image declared and compose mounted only `data`, `library` and `images`. LaTeX drafts (`latex/`) and published versions (`versions/`) lived in the writable layer, so every recreate lost bytes the bind-mounted database still pointed at. The Dockerfile now sets all five roots by `ENV` at the existing in-container paths and declares all five as volumes. Compose mounts `ATRIUM_LATEX_DIR`/`ATRIUM_VERSIONS_DIR`, and its header describes Ward's variables, not `APP_PASSWORD`. `.dockerignore` drops `apps/api/latex`, `apps/api/versions` and `testing_files` from the context.

Docker is unavailable here, so the build, startup-log and recreate checks are **owed**. What was checked: compose parses with five mounts, and `config.ts` under the image's `ENV` resolves every root to its mount path. **The deploy still loses drafts until vps-deploy's `stacks/atrium.ts` passes the two new host dirs and excludes them from its rsync `--delete`**; the full hand-off is in the brief's outcome.


## [2026-10-03] done | Brief 56 — note autosave: one save at a time, failures said out loud, no 1 MiB wall

Notes saved through Fastify's 1 MiB default with every page's strokes in each PATCH. The dirty flag cleared before the request answered, and nothing showed a failure. The hide-flush effect, keyed on the draft, sent a save on every edit, unsequenced.

Server:
- the note routes take a 16 MiB `bodyLimit` (`NOTE_MAX_MB`, floored to whole bytes);
- over the cap they answer 413 `NOTE_TOO_LARGE`;
- `test/notes-size.test.ts` covers both.

Client:
- `useNoteAutosave` chains saves, with at most one queued, and the queued save reads the latest draft;
- the note stays dirty until the save carrying its version answers, and a failure retries every 10 s;
- the hide/unmount flush is registered once;
- export goes through the queue;
- new points are rounded to 4 decimals (pressure 3).

The browser check ran against a scratch base:
- ten strokes made one PATCH;
- with the API down, "Not saved — retrying" showed, and the restart retry carried every stroke;
- a tab closed inside the debounce still saved;
- a 0.004 MB cap showed the too-large message, and undo cleared it.

Two findings:
- a fractional `NOTE_MAX_MB` crashed the boot, fixed by the floor;
- picking the already-active profile is never remembered, filed as brief 74.

## [2026-10-03] done | Brief 57 — the last reading position is written on the way out

`useProgressSync` wrote only from its 1.2 s debounce timer, and its cleanup just cancelled it. Leaving the reader, closing the tab, or switching to a twin or another version within the debounce therefore dropped the last position.
- The pending write now lives in a ref.
- A `[bookId, versionId]` effect flushes it on cleanup, with the old ids.
- `pagehide` and `visibilitychange` flush it with `keepalive`.
- The dedupe includes the book.

Verified on a scratch base with a 12-page PDF and its EPUB twin:
- going home in the same tick as the turns stored page 5, on the server and in IndexedDB;
- closing the tab stored page 8;
- a same-tick twin switch wrote the PDF's page against the PDF;
- a settled reader sent nothing.

Switching back to the PDF still opened page 1. That happens on the original code too: the reopen reads the cached list row, and the twin "touch" writes it back. Filed as brief 75.

## [2026-10-03] done | Brief 58 — an aborted or failed upload leaves no file behind

Uploads streamed straight to their final name with no cleanup. A dropped client, a full disk or a throwing insert therefore left a file, and maybe a cover, with no row, and nothing ever reclaimed it.
- Uploads now stream to `<uuid>.<ext>.uploading` and rename once complete.
- Any failure up to the insert removes the file and the cover, in both the upload and the Gutenberg import.
- The boot sweep also reclaims `<uuid>.<ext>.uploading`.

`test/upload-cleanup.test.ts` covers:
- a real aborted HTTP upload;
- an insert forced to fail by a SQLite trigger, for upload and import;
- the sweep's exact match.

Five of its seven tests fail on the old code. On a scratch base, a 20 MB curl upload killed halfway left nothing, and a real boot removed a planted orphan.

## [2026-10-03] done | Brief 59 — root scripts build the workspaces in dependency order

npm runs `--workspaces` scripts in declaration order, and `["apps/*", "packages/*"]` put the apps before the packages they compile against. A clean `npm run build` therefore failed, and `npm run dev` never built `typeset`.
- Workspaces are now `["packages/shared", "packages/typeset", "apps/*"]`.
- `dev` builds both packages, then also runs `tsc --watch` on typeset, so engine edits reach the worker without a restart.

Verified in a fresh clone:
- `npm ci`, build, typecheck and test (647 + 30) all pass;
- the old order fails with TS2307 there;
- `npm run dev` on scratch roots started all three processes and the watcher rebuilt on edit;
- a first LaTeX compile answered `ready`.

`architecture.md` updated.

## [2026-10-03] done | Brief 60 — the Ward cutover's orphans are pruned (owner gate before deploy)

The cutover dropped `profiles` with foreign keys off, so no `ON DELETE` fired, and `notes`/`note_folders` are `RESTRICT` anyway. Every pre-cutover progress row, note, folder and LaTeX project survived as an orphan. That is data D53 chose to destroy, kept unreachable, and a trap for the next migration that checks `foreign_key_check`.

The fix is a new migration, `20260925000000-prune-cutover-orphans`:
- it deletes those rows, logs the orphaned LaTeX project ids for manual `latex/<id>/` removal, and nulls a surviving note's link to a pruned folder;
- it proves `foreign_key_check` empty inside its transaction;
- the cutover's comments are corrected, comment-only.

Test coverage: `test/cutover-prune.test.ts` walks a seeded pre-cutover database forward. A copy of the 2026-08-25 local database lost its 8 progress rows and 2 notes, kept its 5 books, and ended with 0 violations.

**Not deployed. Production's orphan counts and the owner's prune-or-re-point call come first.**

## [2026-10-03] done | Brief 61 — a Ward outage answers 503, never "signed out"

`verify()` wrapped every `jwtVerify` failure as a 401. That included jose's on-request refetch of Ward's key set, which happens once the 10-minute cache is stale or after a boot. A Ward outage therefore sent signed-in people to Ward's login page, breaking D53's fail-closed rule.
- Key resolution now goes through a wrapper: only `JWKSNoMatchingKey`/`JWKSMultipleMatchingKeys` stay authentication errors, and every other key-set failure is `WardUnavailableError`, a 503.
- The key set now uses the injected fetch.
- Coverage is real-crypto tests (`test/ward-client.test.ts`), including `buildApp` with the real client: an unreachable key set gives 503 `IDENTITY_UNAVAILABLE`, a forged token 401, a live session 200.

The same fix as prm brief 21. The `wzd_auth` reference client's matching change is owed upstream.

## [2026-10-03] done | Brief 62 — a re-published document and a replaced cover are not served stale

The newest file's ETag was the book id, but publishing copies each version over the same path, so a revalidating browser got a 304 and showed v1 as v2. Covers were `public, immutable` for a year under an unversioned URL, though re-publishing and D40's setter both rewrite them.
- The file route without `?version=` now uses `W/"size-mtime"` from its own stat.
- Covers are `private`: immutable only under `?v=<coverVersion>` and revalidated otherwise.
- `LibraryBook.coverVersion` (the cover's mtime, from the existing stat) drives `coverUrl`.

`test/cache-validators.test.ts` covers re-publish, delete-newest and cover replace on the real publish flow. In the browser, a page load after re-publish fetched v2 with a 200.

Reopening within the same SPA session still reuses the in-memory file. Filed as brief 76.

## [2026-10-03] done | Brief 64 — EPUB extraction refuses to inflate past its own ceilings

adm-zip caps inflation only at an entry's own declared size, so a truthful zip bomb in `container.xml`, the OPF or the cover would block the event loop and could exhaust memory on any upload or import.
- Extraction now refuses each entry on its declared size before inflating: 1 MiB container, 8 MiB OPF, 32 MiB cover.
- The refusal is logged and handled like any extraction failure.
- Every `sharp` decode is limited to 40 MP.

Two 2 MB EPUBs that truly inflate to 2 GiB uploaded fine: `/health` peaked at 42 ms and RSS didn't move. The real `testing_files` books extract identically. Crafted-zip tests are in `test/extract-limits.test.ts`.

## [2026-10-03] done | Brief 65 — atrium runs locally on one origin; CORS grants nothing

D54 (2026-09-27) already landed the dev topology and the runbook. Two items had kept the brief open:
- **CORS still reflected every origin.** The registration is removed and `@fastify/cors` uninstalled: since D54 the API is same-origin in dev and in the deploy. `test/cors.test.ts` proves a foreign origin gets no `Access-Control-*` header, on a request or a preflight. Stale comments in `api-client.ts`, `vite.config.ts` and `architecture.md` are corrected.
- **With Ward down the page sits on "Loading…".** That is web-gate work outside this brief's files and needs a choice that keeps offline reading reachable. Filed as brief 77.

## [2026-10-03] done | Brief 66 — the notes list and the profile-delete check never load the ink

`GET /notes` selected every notebook's `data` and JSON-parsed it to count pages, and the profile-delete checks reused that query to count notes, importing the notes model across the layering rule.
- The list now selects four columns plus a SQL page count that matches `parsePages` exactly: array length, 0 otherwise.
- The checks call `countProfileNotes` through the notes service, and the reassign step goes through the service too.

`GET /notes` was byte-identical before and after on one scratch database with malformed and object `data`. Covered by `test/notes-list.test.ts`.

## [2026-10-03] done | Brief 67 — a failed conversion status write cannot wedge conversions

A conversion whose terminal status write threw left its source row `running`, and D47's atomic claim then refused every conversion in the install until a restart. Cancel could not help.

Brief 46's fix, mirrored:
- terminal writes, including cancel's reset, are parked when they throw and logged with the SQLite code;
- they are replayed at the next convert, or at a cancel with nothing running.

One difference from 46: an entry whose book is still in `jobs` is kept rather than dropped, because on this side that can be a cancelled job that writes nothing itself.

`test/convert-status-write.test.ts` forces a real `SQLITE_BUSY` with a second connection holding `BEGIN IMMEDIATE`, for both a job's write and a cancel's reset. Another book converts afterwards with no restart.

## [2026-10-03] done | Brief 68 — two Knex-era read-then-write races closed

Two more members of D47's bug class:
- **Folder moves.** Two opposite moves both passed the cycle check and wrote a two-folder cycle, hiding both subtrees and their notes.
- **Preferences.** Two PATCHes both merged over one snapshot and lost a key.

Each check-and-write is now one transaction inside its model function, every statement on `trx`: `updateNoteFolder` (the rename joins it) and `updateProfilePreferences(id, merge)`, with the merge rule kept in the service. `test/write-races.test.ts` races the service functions: one move wins and the other gets `CYCLE`, and both preference keys persist. Both fail on the old code.

## [2026-10-03] done | Brief 69 — retired what removed features left behind

Deleted `password.ts`, `scripts/seed.example.ts`, the `seed` script and its ignore entry, all D53 debris. `CONVERT_TIMEOUT_MS`, required but used only in a log line since D34 retired the synchronous convert route, is gone from the schema, `index.ts`, `.env.example` and the test harness. D29's parenthetical is updated. The API boots with the variable present (ignored) and absent.

## [2026-10-03] done | Brief 70 — dropping several files adds all of them, or says why not

All three upload entry points read only the first file, so an album drop added one track, silently.
- `UploadZone` now hands up every file (`onFiles`, a `multiple` picker) and names the rejected ones, keeping the old message for a single file.
- `useUploadQueue` uploads them one after another and names any that fail.
- The buttons read "Adding 3 of 12…".

Browser-verified on a scratch base: 3 + 1 invalid landed in drop order with the invalid one named; the picker did the same; and a mid-queue API kill reported the failed file, which a retry then added.

## [2026-10-03] done | Brief 71 — the corpus and CLAUDE.md describe the auth that exists

CLAUDE.md, architecture.md, api-layering.md and the glossary still described D30's deleted auth: users, sessions, scrypt, `/auth/*`, `?token=` and the seed script.
- They now describe Ward's guard and `profiles.subject`/`profile_selections`, checked against the guard, the cutover migration and the selection model.
- Glossary: **Session** and **Account** are redefined, and **Seeded account** is retired.
- D17 is marked revised (2026-09-06, the container image, reason from commit `6dc88fe`).
- status.md gained the 2026-09-06, 09-27 and 10-03 entries and rows 63 and 71–77. Its August narrative moved into the archive chain, with a new `status-history-v2.md` so every page stays under 200 lines.
- Two stale code comments in `ward.guard.ts` are noted in the outcome.

## [2026-10-03] done | Brief 72 — dependency and Node versions back in line with D21 and D23

Every caret is pinned to its resolved version. `sharp` is one 0.35.4 copy. The Node line moves to 24 (`.nvmrc` 24.14.1, `engines` `>=24`, `@types/node` 24.19.1), matching the dev box and the container. That was taken on the brief's recommendation without the owner, and D23 marks it revisitable. `npm ci`, typecheck, build, test (647 + 69) and the docs build all pass.

## [2026-10-03] done | Brief 73 — a 500 does not send the error's message to the client

atrium had no error handler, so Fastify's default answered a 500 with the error's message: for a Knex error, the full SQL with bound values. One `setErrorHandler` in `app.ts`, set before everything, now answers any 5xx `{ error: "INTERNAL" }` and logs the real error. A Fastify 4xx keeps its message. `test/errors.test.ts` covers a thrown SQL-message error and a real SQLite failure behind the notes route's own handler.

## [2026-10-03] done | Brief 74 — picking the already-active profile is remembered

`switchProfile` returned early for the active profile without storing the choice, so a one-profile account met the picker on every load. The early return now writes the stored id. Browser-verified: a one-profile reload skips the picker, the 24 h idle window still brings it back, and a two-profile switch is remembered.

## [2026-10-03] done | Brief 75 — switching back to a converted twin resumes where it was left

The reader took a book's resume position from the library list row. For a converted pair that row is the card, and it carries whichever twin was read more recently, so after the EPUB the PDF "resumed" from a CFI (page 1). The twin touch also wrote that merged position onto the PDF.
- The hydrate now resumes from the book's own row, fetched fresh with `GET /library/:id`.
- The touch sends that row's values.

Browser-verified: PDF at page 6 → EPUB → back opens on 6, and a same-tick turn to 8 before the switch reopens on 8.

## [2026-10-03] done | Brief 76 — a versioned document reopened in the same session is fetched again

The reader reused its in-memory file whenever the reopened book was the one already loaded, so a re-published document kept its old bytes all session. A versioned document already in memory is now dropped on mount and hydrated again; unversioned books keep the reuse.

The scratch run also showed the bigger half: even a fresh page load opened the version the saved position was measured in, not the newest, against brief 38's decisions 9 and 10. Filed as brief 78.

## [2026-10-03] done | Brief 78 — publishing releases reading positions on the version it supersedes

The reader opened the version a saved position was measured in. Reading the newest version recorded it, so every later publish left readers on the old one, against brief 38's decisions 9 and 10. Publishing now clears version, locator and fraction on positions measured in the version it supersedes, after the new version is committed. Those readers open the newest at page 1, and explicit pins to older versions stay. Covered by `test/publish-positions.test.ts`, and browser-verified with brief 76.

## [2026-10-03] done | Brief 77 — with Ward down, the app says so instead of "Loading…"

The session gate resolved Ward's 503 `IDENTITY_UNAVAILABLE` as `unlocked`, so the app sat on "Loading…" or blamed the API. It now has an `unavailable` state: the message, Retry, automatic retries (15 s, `online`, tab shown) and a link to downloaded books when there are any. A network error still unlocks. Two older bugs blocked offline reading whenever the library list could not load, and both are fixed here. The reader's twin resolution waited for that list forever. The downloaded-books query paused once the browser went offline. Verified against the local Ward container, stopped and started, and on the production build offline.

## [2026-10-03] fix | The container could not typeset: brief 55's Docker checks found it

Running brief 55's owed Docker checks once Docker was available: the context excludes the three paths, and the startup log names all five roots. The recreate test failed at its first publish. The prod image shipped `packages/typeset/dist` without `assets/`, so the typesetter had no fonts and **every LaTeX compile in a container failed**. The Dockerfile now copies the assets. After that, a draft and a published version (its PDF, zip and library copy) survived two container recreates on scratch mounts. The vps-deploy change from brief 55 is still owed.

## [2026-10-04] decide | Owner answers: brief 60 prunes, Node 24 stands, brief 55's deploy change made

Asked directly: the rows the Ward cutover orphaned are **pruned as D53 says**, after a copy of the production database (re-pointing them to `Default` was declined). Brief 72's Node 24 is **confirmed** (D23). With the owner's go-ahead, brief 55's vps-deploy follow-up was made there (`7dc0ccd`): the latex and versions folders survive deploys, and atrium's dead secrets are gone. Nothing deployed.

## [2026-10-04] change | Brief 61's upstream half landed in Ward

wzd_auth `496b9e6` gives `@ward/client`'s `verifyAccessToken` the same classification atrium has: a key set Ward cannot serve is `WardUnavailableError`, and only a missing or ambiguous key counts against the token. Its integration guide's fail-closed rule now names the key fetch.

## [2026-10-06] decide | The Calibre question is closed; the two quality checks are dropped

The open question said this machine's Calibre could not convert any book with an outline. That was the pip `lxml` in `~/.local` shadowing the distro one (libxml2 2.14.6 against html5-parser's 2.9.13). Under `PYTHONNOUSERSITE=1`, which `calibre.service.ts` already sets, an EPUB with a four-entry outline converted to PDF and back. The owner chose to drop brief 34's two unrun checks (two-column PDF→EPUB, scanned PDF) rather than run them. D34's caveat, quoting Calibre's manual on PDF input, covers what they would have measured.

## [2026-10-07] capture | Brief 79 — study Jellyfin and compare it with Atrium's media half

The owner asked what Atrium could do better than Jellyfin and how the two implementations differ. Filed as brief 79, a gated research run: run Jellyfin at a pinned tag next to Atrium on the same sample media, compare along fixed axes (ingest, metadata, playback, music, video, books, people, resume, offline, ops), and end with a ranked shortlist and three revisit questions for the owner (ffmpeg, folder ingest, online metadata). The brief carries a code-checked inventory of Atrium's side and a sourced Jellyfin baseline. Nothing built.

## [2026-10-08] decide | The Jukebox: the Discord bot plays atrium's music (D55 to D57)

Grilled with the owner across two rounds. just-a-bot will play atrium's music
in Discord voice channels, and any signed-in profile gets a Winamp-style page to
steer it.
- **D55:** the bot is its own Ward account, and atrium treats an account whose
  only `atrium` role is `jukebox` as an allowlist. It is the first role atrium
  reads, and it exists because the library has no owners.
- **D56:** the Playlist is the music library, so delete on the Jukebox page is a
  real library delete. It sits behind a confirmation the page adds, since the
  home grid's Remove has none.
- **D57:** atrium owns every Player in SQLite, and the bot long-polls for
  commands and fetches audio on its own requests.

New glossary page [glossary-jukebox.md](wiki/glossary-jukebox.md): Jukebox,
Player, Track, Playlist, Queue, Queue entry, Bot account. The glossary's media
kind now reads `audio`, matching the code, and the Dock is defined as local
playback only.

## [2026-10-08] capture | Briefs 80-82: the Jukebox

80 enforces the `jukebox` role and lists the owner's Ward console steps. 81 is
the API and the contract the bot builds against. 82 is the page, and adds "Add
to Discord queue" to music tiles. The bot side is just-a-bot briefs 25 to 27.
Nothing built.


## [2026-10-08] done | Brief 80 — the `jukebox` role is an allowlist

A caller whose atrium roles are all `jukebox` now reaches only `/jukebox/*` and
the file and cover of `audio` items. Everything else is 403
`JUKEBOX_ROLE_FORBIDDEN`, matched on the route pattern. `jukebox` beside any
other role is still full access. 18 new tests. The two Ward accounts are the
owner's to create.

## [2026-10-08] done | Brief 81 — the Jukebox API

Four tables, the `jukebox` module and the shared contract. Atrium now keeps
every Player: Queue, history, shuffle picks, and the commands the bot
long-polls for. The next-Track rules are as specified, and the outcome lists the
calls the brief left open (history on Stop, idle never keeping a Track, the
collator). 18 new tests. A `wait=20` poll held 20 s and answered a command in
under 20 ms, both through Vite and through the container.

## [2026-10-09] done | Brief 82 — the Jukebox page

`/jukebox` shows each Player's song, progress, transport, voice channel, Queue
and the whole Playlist, with MP3 upload and a two-step delete. Music tiles get
"Add to Discord queue". Checked in the browser against a stand-in bot, which
found two faults in brief 81's status rules. A bot restart is now its
fresh-cursor poll, and a report carries state only for the current play while
atrium has not stopped it. New page [jukebox.md](wiki/jukebox.md).

## [2026-10-09] done | Brief 79 — Jellyfin studied, options waiting on the owner

Ran Jellyfin 12.2.0 locally and loaded the same films, album, books and comic
into both apps. Atrium is ahead on adding from any browser, household profiles,
books (real PDF covers and titles where Jellyfin showed an icon and a filename),
and files with no online match. Jellyfin is ahead on playback (speed,
subtitles, transcoding), albums and queues, and online metadata; its web client
has no gapless playback. New page [jellyfin-comparison.md](wiki/jellyfin-comparison.md)
with a ten-item shortlist; four questions in
[open-questions.md](wiki/open-questions.md), including the 50 MB upload ceiling,
which refused a 64 MB film.

## [2026-10-09] todo | Briefs 83–86 filed (four reader and editor bugs); overview "Runs" refreshed

Seen while capturing README screenshots with Project Gutenberg EPUBs. Not
fixed, and none reproduced a second time here; each brief carries code leads,
marked as leads. 83:
a theme change moved page 40 to 41. 84:
A+ and A- lose the place. 85:
the 401 redirect drops unsaved LaTeX source.
86: the arrows sit on
the text at 390 px. Also fixed [overview.md](wiki/overview.md) "Runs", which
still said local dev only with Calibre on the host: it now says deployed
behind Ward, Calibre in the container image.

## [2026-10-13] build | Local accounts again, with "Sign in with Ward" (D58)

Ward's brief 22, built here. Atrium has its own login page again, in the
Reading Room design, and "Sign in with Ward" is a button on it. Accounts,
passwords, lockout and sessions are Ward's shared library, vendored into
`apps/api/vendor/ward` and `apps/web/vendor/ward` at 0.2.0 and never edited;
`modules/ward/` (the hand-written JWT and introspection client) is deleted, and
`modules/auth/auth.guard.ts` registers the library's plugin first and then
atrium's own hook (D55's allowlist, the active profile). The session is
`atrium_session` at `Path=/atrium-api`; covers and media load because
`apiUrl()` puts every URL under that prefix. The library shares Knex's single
connection rather than opening a second one.

**Data:** a boot task (`database/ward-subjects.ts`) makes every
`profiles.subject` a local user whose id is that subject, linked to it, named
`user-<first 8 characters>` (atrium never stored Ward usernames) with full
access. `profiles.subject` keeps its name. A new migration drops
`profile_selections`, whose keys were Ward refresh families. Revision notes on
D30, D35, D53, D54 and D55; glossary Account, Seeded account and Session.

**Verified:** 113 API tests (new: local sign-in and the guard, the subject
migration, the Ward routes over a fake `fetch`, including a Ward-ended session
and a Ward outage that leaves a password session working); typecheck and both
builds. A boot against scratch storage with the local Ward container: a seeded
account signed in with curl (`Set-Cookie: atrium_session=…; Path=/atrium-api;
HttpOnly; SameSite=Lax`), `/library` and `/profiles` answered 200 with it, and
`POST /auth/ward/start` answered an authorization URL on `localhost:8792`,
which Ward accepted. Not driven in a browser: the dev server was not started.

**Owed:** the deploy (the Dockerfile copies `apps/api/dist` only and must also
copy `apps/api/vendor`; new env `PUBLIC_ORIGIN` and the `WARD_OIDC_*` set),
seeding the owner's account, and just-a-bot signing in with a local `jukebox`
account, since atrium no longer reads Ward's cookie.

## [2026-10-18] todo | Brief 87 filed: the docs site moves from Starlight to Docusaurus

The owner's call (2026-10-18), one brief in every repo with a docs site. 87 keeps the URLs, the base, `dist/` and both themes. Building this corpus through Docusaurus found one link into `wzd_auth` that Starlight turned into a 404; the new sync maps it to Ward's GitHub repo. Four wiki pages the old list left out need a publish-or-deny call. The deploy waits on vps-deploy brief 11.

## [2026-10-19] build | Brief 83: a theme change keeps the page

Reproduced at 390 px on *Pride and Prejudice*: page 55 went to 56 on a theme
change. The repaint nudge's `rendition.clear()` builds a new section iframe,
and epub.js placed the CFI while Newsreader was still loading, so the text
reflowed one page back under the scroll offset. The nudge now waits for the
iframe's fonts and displays the CFI again, read before the settings change.
Outcome in 83.

## [2026-10-19] build | Brief 84: a font size change keeps your place

The repaint nudge read the reader's place 180 ms after the new size had
reflowed the section, so A+ saved earlier text and A- later text. The place is
now read before the change and kept across a burst of presses and while the
reader stays on the page it landed on, which also stops the redisplay walking
back a few lines per press. The redisplay waits for the section's width to
settle, not only for its fonts, which brief 83's fix had relied on. Outcome in
84.

## [2026-10-19] build | Brief 85: unsaved LaTeX source survives a sign-out

Confirmed the loss: a 401 puts the login page up in place and unmounts the
editor with its unsaved buffer. Every unsaved edit is now copied to
localStorage, keyed by account, profile, project and path, and removed when a
save lands. After sign-in the editor offers the copy back with Restore or
Discard. Signing in as another account deletes the copies. Outcome in
85; the same gap
in Notes is brief 88,
filed today. [latex.md](wiki/latex.md) has a section on it.

## [2026-10-19] build | Brief 86: the page-turn circles leave the text alone

At 390 px each circle covered about 29 px of the EPUB text, and the overlap
lasts up to about 675 px because both readers set the page in the 620 px
measure. The circles are now hidden below 740 px, where they fit outside the
measure; phones turn by swipe and tap zones, keyboards by the arrow keys.
Outcome in 86;
[reader.md](wiki/reader.md) notes it.

## [2026-10-19] build | Brief 87: the docs site runs on Docusaurus

Same base, same `dist/`, same URLs, both themes with the toggle; the colours
match the Starlight site in both modes. The sync now discovers pages, and the
owner chose to publish the four the old list left out (Jukebox, its glossary,
the Jellyfin comparison, the 2026-08-26/27 status archive). The one link into
`wzd_auth` now goes to Ward's GitHub repo. Not deployed: vps-deploy brief 11
switches the docs stack's check to `assets/` first. Outcome in
87.

## [2026-10-21] todo | Briefs 89-99 filed from the 2026-10-20 improvement sweep

The owner asked for every Now and Next item of the 2026-10-20 sweep as a brief. The September
sweep (53-72) and 73-88 cover what came before, so this one read the accounts rework of
2026-10-13 (not deployed) and the Jukebox (80-82): two finders, every item re-read against the
code, the lockout and the Jukebox races reproduced on a built copy, plus a fresh-clone check
(typecheck needs a build first; two tests need Calibre). 12 raw findings, none dropped, filed
as 11 briefs. 89-91 should land before the accounts rework is deployed. Listed in
[status.md](wiki/status.md).

## [2026-10-21] build | Brief 88: unsaved Notes ink survives a sign-out

Reproduced first: a stroke drawn after the session cookie was deleted got a
401 on its autosave, the login page replaced the editor, and after signing in
the note had lost it. Each save now copies the note to IndexedDB first (a
note can be 16 MiB, past localStorage's limit), keyed by account, profile and
note, and a save with nothing newer waiting removes it. After sign-in the
editor offers the copy back with Restore or Discard, the same banner as the
LaTeX editor's, now shared. Signing in as another account deletes both kinds
of copy. The stash module moved to `lib/unsaved-stash.ts`; LaTeX keeps its
localStorage keys. Outcome in
88;
[latex.md](wiki/latex.md) covers both editors.

## [2026-10-27] build | Brief 89: the sign-in lockout counts clients behind the proxy

`.env.example` now lists `AUTH_TRUSTED_PROXIES=172.16.0.0/12`, Docker's default
bridge range, and says how to find the real subnet; the docs and the compose
comment say it is required in a container. With `NODE_ENV=production` and the
variable unset, the API warns at boot. A new test signs in through a bridge peer:
one client's five wrong passwords lock only that client. Owed by the owner: the
value in vps-deploy's env before the accounts rework is deployed. Outcome in
89.

## [2026-10-27] build | Brief 90: the first deploy keeps every household member's way in

The first boot with local accounts now logs each Ward subject it turned into a
passwordless `user-…` account, and how that account gets in (with Ward off, that
it has none yet). `seed:user --set-password` sets the password of an existing
account and touches nothing else; there is no `--rename`, because the vendored
library cannot change a username. `docs/getting-started.md` has the first-deploy
steps, and status.md no longer asks for a seeded owner account, which would have
been an empty one. Outcome in 90.

## [2026-10-27] build | Brief 91: jukebox.md names the bot's local account

[jukebox.md](wiki/jukebox.md) said the bot signs in as a Ward account and named
the deleted `ward.guard.ts`. It now says the bot has a local `jukebox` account,
made with `npm run seed:user`, that signs in with `POST /atrium-api/auth/login`,
and links D55 as amended by D58 and `auth.guard.ts`.
[glossary-jukebox.md](wiki/glossary-jukebox.md)'s "Bot account" says the same.
Outcome in 91.

## [2026-10-27] build | Brief 92: deleting the playing song keeps the Jukebox's place

A library delete of an audio item now goes through the Jukebox's `deleteTrack`, in
the same transaction as the row: a Player's cursor on the Track moves to the one
before it, a playing current Track advances as if it had ended, a paused one stops.
Before, the foreign keys nulled the cursor and the next song was the library's
first. Tests cover the middle song, the last song at repeat off, a deleted cursor
and a paused song. [jukebox.md](wiki/jukebox.md) has the rule. Outcome in
92.

## [2026-10-27] build | Brief 93: typecheck and test work on a fresh clone

A root `build:packages` script builds `packages/shared` and `packages/typeset`,
whose types and code live in `dist/`, and `pretypecheck` and `pretest` run it. On
a fresh clone and `npm ci`, `npm run typecheck` went from TS2307 to exit 0, and
`npm test` from 23 failing API test files to green. `docs/getting-started.md`
lists build, typecheck, test. Outcome in
93.

## [2026-10-27] build | Brief 94: an idle report waits for the bot's advance

An idle status report for the current play now stamps a new column,
`jukebox_players.idle_reported_at`, instead of idling the Player, so the bot's
`advance` that follows plays the next Track. With no advance within 5 s the Player
goes idle the next time anything reads or changes it. Lost voice now takes two
reports in a row. [jukebox.md](wiki/jukebox.md) has both rules. Outcome in
94.

## [2026-10-27] build | Brief 95: a Player stops after five failed songs

The bot's `error` advances are counted per Player (a new column); an `ended` one
resets the count, and the fifth in a row goes idle with a `failure` the Jukebox
page shows as "Playback failed: …" until the next play. `Player` gains `failure`
in the shared contract; just-a-bot's briefs that restate it were out of reach and
owe a note. Checked by tests and in a browser with a stand-in for the bot.
Outcome in 95.

## [2026-10-27] build | Brief 96: no pretend play outside a voice channel

Play, Resume, Next, Previous and Play-this-song answer 409 `NOT_IN_VOICE` while a
Player has no voice channel, instead of starting a Track the bot cannot play. The
Jukebox page disables them and says to pick a channel and press Join. Checked by a
test and in a browser with the stand-in bot. Discord's `/jukebox` now gets the 409
too; how just-a-bot words it is unchecked. Outcome in
96.

## [2026-10-27] build | Brief 97: the bot's streams are not opens

The library file route no longer records an open for the jukebox-only account, so
songs the bot plays stay where they were on the home grid and its Range requests
write nothing. A test covers the bot and a member. Outcome in
97.

## [2026-10-27] build | Brief 98: the tile menu works from the keyboard

A tile's More actions menu is Base UI's Menu now, not modal. Checked keyboard only
in a browser: Tab to a music tile's trigger, Enter, Enter on "Add to Discord queue",
and the song was in the scratch Queue. The main chunk grows by about 12 kB gzip.
Outcome in 98.

## [2026-10-27] build | Brief 99: the Calibre tests skip without Calibre

The two conversion status-write tests probe `ebook-convert` once with the API's
`isCalibreAvailable()` and skip with "Calibre not installed" when it is missing.
With it off `PATH`: 127 pass, 2 skipped; with Calibre: 129 pass. Outcome in
99.

## [2026-10-28] decision | The Jellyfin study's four questions answered (D59)

The owner answered all four in a grill: ffmpeg stays out (no remux, no
transcoding); upload stays the only way in (no watched folder, no import
command); `MAX_UPLOAD_MB` stays 50, so films don't go in Atrium; and metadata
comes from the file plus a Look up the user asks for (shortlist 6: MusicBrainz
and the Cover Art Archive for music, Open Library for books, keyless; films only
if a TMDb key is ever registered). Recorded as D59; open-questions.md is empty.
The lookup's brief is to be written.

## [2026-10-28] todo | Brief 100: look up metadata on request

Brief 100 builds D59's
lookup: a Look up item in the tile menu for music and books searches
MusicBrainz (with the Cover Art Archive) or Open Library from the API, shows
candidates, and applies only the fields the user keeps, the cover through the
existing sharp path. No films (no TMDb key), nothing on upload.

## [2026-10-28] done | Brief 100: look up metadata on request

Brief 100 built D59's
lookup (`2ef5d43`): Look up… in the tile menu for music and books opens a
dialog that asks MusicBrainz (Cover Art Archive covers) or Open Library through
the API, never the browser, and Apply writes only the ticked fields, the cover
through D40's setter, failing before any write. MusicBrainz is held to one
request a second by a process-wide gate. Sources mocked in 18 API tests;
checked in a browser on a scratch library and once against the real services.
No `npm run lint` exists in the repo. Owner question: the User-Agent's contact.


## [2026-10-28] decision | The lookup's User-Agent keeps the repo URL as its contact

Brief 100 asked which contact the MusicBrainz User-Agent should name. The repo is
public (its GitHub page answers without a sign-in), and MusicBrainz accepts a URL
as the contact, so `LOOKUP_USER_AGENT` in `apps/api/src/modules/lookup/lookup-http.ts`
stays as built. The owner took the recommended answer; no address was added.

## [2026-10-31] maintenance | README checked; `.env.example` boots on local accounts again

A README refresh pass with the readme-docs standard. The README now names brief 100's lookup: metadata comes from the files and, on request, from MusicBrainz, the Cover Art Archive or Open Library, one item at a time; it had said "only from the files". The images were not retaken: the app changes since 2026-10-09 (the tile menu, the lookup dialog, the reader keeping its page, the page-turn circles) change none of the default screens shown, and today's empty library has the same header and filters as the hero. Gutenberg, the source of the demo library in `docs/images/shots.md`, is not reachable from this workspace, so the images could not have been rebuilt here anyway.

Found while running it: a straight `cp .env.example .env` set `WARD_OIDC_ISSUER` with an empty client key, and the API refused to start (`WARD_OIDC_ISSUER is set but WARD_OIDC_CLIENT_KEY is not`), against the file's own comment that an unset issuer means local accounts only. The five `WARD_OIDC_*` lines are now commented out; Ward's `seed.mjs` still supplies them. Checked: `npm install`, `npm run dev` on scratch roots reached `API ready` and served `/atrium/`, `seed:user` made a test account, and it signed in.

`docs/architecture.md` linked two docs-site pages at their old Starlight paths; they point at `apps/docs/docs/` now. `bash corpus/lint.sh` still fails, as it did before this pass, on four links: `wiki/performance.md` into the gitignored `playwright/perf/`, and `wiki/decisions.md` into the sibling `wzd_auth` checkout, which a clone of this repo alone does not have.

## [2026-11-02] maintenance | Briefs reset

Part of an estate-wide reset. The ninety-nine briefs in `briefs/done/` and the superseded 36 are
folded into the wiki and deleted; brief numbering restarts at 01. The last commit that held them
is `cd7925f`: read one with `git show cd7925f:corpus/briefs/done/40-engine-math.md`. Brief
numbers in the entries above refer to that set.

The typesetting engine's code named its scope as "brief 40's In list" and the like, so the In and
Out lists of the foundation, the figures-tables-bibliography work and the math work now live in
[typeset-scope.md](wiki/typeset-scope.md), and the code says "the declared scope". status.md
becomes a dated line per area; it also said the accounts change was not deployed, which Ward's
record of the 2026-10-13 cutover contradicts. The other pages name the work and its date.
architecture.md and conversion.md gain two facts only the outcome notes held (the fresh-clone
build order, the Calibre test skip).

Code comments, test titles and CLAUDE.md no longer cite brief numbers, and parenthetical plan
tags like "(chunk 11)" or "(chunk 39.4)" are gone too. Left as they were: the diagnostic strings
the engine prints ("out of scope for brief 37", "on brief 40's Out list") and a docs sidebar
label, since string literals stay; the dated migration files; Ward's vendored library; and about
120 prose mentions of a spec's chunks or decisions ("chunk 8 will add", "decision 10"), which
cite the deleted briefs' internals and can be reworded when that code is next touched.

Lint on this checkout also failed on three links from performance.md into `playwright/perf/`,
which is gitignored and so absent from a fresh clone; they are plain paths now.

## [2026-11-10] todo | Briefs 02-04 revised to the grilling's answers; redesign brief 05 added

Revised briefs 02-04 for the owner's answers and technical calls of 2026-11-10. Brief 02:
`house-style` is vendored (Q6), width 120 stays as the measured least churn and the one-off
reformat cost (Q8, Q51), `!` is an error in source and a warning in tests with the 129 in
`packages/typeset/src` fixed in their own step (Q47), `noUncheckedIndexedAccess` deferred with
its counts (Q50), `allowForKnownSafeCalls` for `node:test` (Q12), the root `CLAUDE.md` is short
and the corpus schema moves to `corpus/CLAUDE.md` (Q46). Brief 03: Base UI only under `ui/`
(Q15), a guarded `ToggleGroup` for the theme switch and the font picker, which save on each
choice, and a `RadioGroup` for editor-state choices (Q41, Q57), the Drawer note about the
reader's page-turn swipe kept (Q40), native selects stay native (Q16). Brief 04: no
`loadConfig()` factory, since import-time config is allowed; the flat `{ error: CODE }` body
stays and Fastify's own 4xx pass through (Q43); `modules/` becomes `features/` (Q23);
validation before authorisation accepted (Q52). Added brief 05, a redesign with Hallmark on the
estate board, inside the enforced Reading Room design system (Q39).

## [2026-11-10] done | Brief 01 — Base UI 1.9.0

`@base-ui/react` 1.6.0 to 1.9.0, pinned exactly in `apps/web` (4299ea1). Eight lockfile entries moved, all Base UI's own tree. Typecheck and build pass before and after; the renamed OTPField and `sanitizeValue` are not used. Not done: release-notes read, browser check of the four primitives, `docker build`. Needs a deploy.

## [2026-11-11] done | Brief 02 — The house style and the quality harness

Atrium adopted the estate's harness (D60): Prettier at 120 in one blame-ignored reformat, the vendored `house-style` 1.1.0 ESLint config with typed rules, knip, dependency-cruiser and `npm run check` / `check:fast`. TypeScript 6.0.3, `verbatimModuleSyntax` and `erasableSyntaxOnly` on, `NodeNext` for the API, the six parameter properties fixed. 170 source `!` removed (147 deleted, 23 narrowed through the new `present()`), 29 promise findings fixed, zero lint errors. Warnings stay for the React compiler rules (46), three API files that read the environment, and 26 import cycles; the two convention checkers run `--warn-only`. The root `CLAUDE.md` is now the short commands file, and the corpus schema moved to `corpus/CLAUDE.md`. Details and counts: [briefs/done/02-the-house-style-harness.md](briefs/done/02-the-house-style-harness.md).

## [2026-11-12] done | Brief 03 — Base UI by the conventions, with the theme switch

Every Base UI import now sits under `components/ui/` (Dialog, Drawer, Popover, Menu, Slider, Toast, RadioGroup, ToggleGroup, Toggle) and `check-base-ui` runs strict. The contents and search panels are drawers, the two form dialogs ignore an outside tap, the update prompt is a Base UI toast, stacking comes from `--z-index-*` tokens, and `better-tailwindcss` runs in lint. System is a fourth theme choice on the per-profile preference (the shared schema gained `"system"`), the theme and reading font are guarded toggle groups. Browser steps and before/after screenshots passed. Needs a deploy of the API with the web app (`all`). Details: [briefs/done/03-base-ui-by-the-conventions.md](briefs/done/03-base-ui-by-the-conventions.md).

## [2026-11-12] done | Brief 04 — The API in the house code structure

`apps/api` follows the estate's code structure (D62): `server.ts` listens with close-with-grace, the timeouts and `trustProxy`; `app.ts` builds; `config.ts` alone reads the environment (`n/no-process-env` is an error); `plugins/` holds the error handler, the auth guard and multipart; each domain is `features/<name>/` used through its index; the stores other features read moved to `db/`, so the API has no import cycle. zod is 4.6.7 and every route declares its schemas through `@fastify/type-provider-zod`, a response schema on every JSON route; `check-structure` runs strict (94 errors to 0). The before and after JSON of 257 captured replies: no field dropped, every Jukebox reply (the bot's included) byte-identical, 12 library-book replies with keys in the schema's order, and 2 replies where a malformed body on a foreign or unknown id is now a 400 before the 404 (Q52). A shutdown answers the bot's held long poll and cuts media streams, so SIGTERM exits 0 at once. Needs `all`. Details: [briefs/done/04-the-server-in-the-code-structure.md](briefs/done/04-the-server-in-the-code-structure.md).

## [2026-11-13] approved | Brief 05 — the redesign direction "Rail and reading table"

The owner approved the redesign direction "Rail and reading table" on the estate redesign board, with every question on the board standing as proposed. It reopens D33 (a) and PRODUCT.md principle 1 (a persistent rail and bottom bar), D61's theme placement, D42's tint clause and `label-caps`; the build records them as D63 once the shell ships.

## [2026-11-13] done | Brief 05 — the redesign, "Rail and reading table"

The web app now follows the approved direction (D63; D33 (a), D42's tint clause and D61's theme placement carry `REVISED 2026-11-13 → D63` markers, and PRODUCT.md principle 1 a dated note). A persistent shell (a 232 px rail at 1280, a 64 px bottom bar and raised top bar on a phone, the theme group at the rail's foot or in a popover on the top bar's button), the new light, sepia and dark tokens with stronger kind tints, sentence-case labels at 12 px or more, tinted tile cards on a six-column grid, Notes as one raised list card, a lifted reader pill with corner running heads, and the new tokens on every undrawn screen. `wiki/design.md` is rewritten from what shipped (its components and motion moved to `design-components.md`), with a revised checklist. Playwright (focus ring, reduced motion, 390 overflow, the theme group, the page-turn swipe) and `npm run check:contrast` are new. No API change: a web deploy.

## [2026-11-19] done | Brief 06 — Linking Ward asks for the password, and a username can change

Both vendored copies moved from ward-auth 0.3.1 to 1.1.0. Link and Unlink Ward take the account's password, typed beside the button; Account settings gain a Username section (the rename route, on since 0.4.0, kept because nothing is keyed by the name: profiles use the account id). A taken name and a look-alike answer `username_taken`. Migration 5 runs by itself at the first boot. Needs `all`. Details: [briefs/done/06-linking-ward-asks-for-the-password-and-a-username-can-change.md](briefs/done/06-linking-ward-asks-for-the-password-and-a-username-can-change.md).


## [2026-11-20] maintenance | The redesign's board page copied into the repo

The estate redesign board is a private canvas, so `design/estate-redesign/` now holds a copy of this app's page on it and the build behind it: the directions, the judges' and the controller's rulings, the critique, the token hand-off, the board's notes, the owner's decisions, the proposed screens (as HTML with renders, or as the board's own artboard sources), and today's shots from before the redesign. It is the design record of brief 05, which built it; its README says what each file is. Prettier and the Docker build skip the folder.

## [2026-11-24] done | Brief 07 — the API image installs only the API's workspaces

`proddeps` installs the production dependencies of `@ebook-reader/api`, `shared` and `typeset` only, and `prod` copies the extra `apps/api/node_modules` that leaves. The image goes from 1.69 GB to 1.25 GB (the node_modules layer from 690 MB to 252 MB); no Docusaurus, webpack, rspack, react-dom or codemirror. The upload, cover, thumbnail, convert and LaTeX walk gives the same results on both images. EPUB to PDF fails in Calibre as root on both (no `--no-sandbox`), a separate follow-up. Needs `server`, not `deploy`. Details: [briefs/done/07-the-api-image-installs-only-the-apis-workspaces.md](briefs/done/07-the-api-image-installs-only-the-apis-workspaces.md).

## [2026-11-24] done | Brief 09 — EPUB to PDF works: the API runs as a non-root user

The `prod` stage ends in `USER node` and creates the five storage roots owned by node. Calibre's WebEngine keeps its sandbox, so EPUB to PDF finishes in a local container where it failed as root; the rest of brief 07's walk is unchanged. The box's bind-mounted roots need handing to uid 1000 from inside a container before the deploy (rootless daemon). Needs `server`. Details: [briefs/done/09-epub-to-pdf-runs-as-a-non-root-user.md](briefs/done/09-epub-to-pdf-runs-as-a-non-root-user.md).

## [2026-11-24] fix | The chown before brief 09's deploy is staged and runs in the live container

The controller's review of brief 09 rewrote the owner step in `wiki/conversion.md`. The step now
runs `docker exec -u 0 atrium-api` on the running container, so it doesn't depend on an image tag.
It starts with `versions`, the smallest folder, and goes on to the rest only after a live check.
The page also says outright that the step comes BEFORE any deploy or rollout that carries `USER
node`. Brief 07's deploy now carries it too, because both briefs sit on main.

## [2026-11-24] done | Brief 08 — spike: a smaller Calibre for ebook-convert

Calibre's own Linux tarball (9.19.0) unpacks to 912 MB, plus about 30 MB of system libraries,
against 767 MB for the apt layer in today's image. It is about 175 MB larger, not 150 MB smaller,
so the spike stopped at the cheap check: no image built, Dockerfile unchanged. Hand-trimming the
tarball (grammar checker, translations) projects to about 110 MB under today's layer, still short.
Measurements and the pin that would have been used are in `wiki/conversion.md`.

## [2026-11-24] todo | Briefs 10 and 11 from the infra review of 2026-11-24

Filed from the estate's infra review. Brief 10: the image's `deps` stage installs only the three workspaces the
API compiles (about 609 MB less per cold build on the box), the base is pinned to `node:24.22.1-bookworm-slim`,
the syntax line to an exact frontend version, the toolchain line takes the other Debian images' text so the box
caches it once, and the runtime gets `MALLOC_ARENA_MAX=2`. Brief 11: `pdf-to-img` loads on first use and sharp
keeps no cache and one thread, measured before and after. Both ship with `node cli.ts atrium server`.

## [2026-11-24] done | Brief 10: the image's build stage installs only what the API compiles

The `deps` stage installs the three workspaces the API builds (`node_modules` 1043 MB to 408 MB; the stage 1.74 GB to 1.02 GB, final image unchanged at 1.25 GB). Base pinned to `node:24.22.1-bookworm-slim` (the floating tag had moved to 24.22.3), syntax line to `1.20.0`, toolchain line matches the other Debian images, `MALLOC_ARENA_MAX=2` set. Walk on the new image matches. Owner step: brief 09's chown if not yet run, then `node cli.ts atrium server`.

## [2026-11-24] done | Brief 11: pdf-to-img loads on first use, sharp keeps no cache

`pdf-to-img` is imported on first use in `gradeEpub` and `extractPdf`; sharp runs with no cache and one thread (`lib/sharp.ts`). Idle memory after boot 163.3 to 139.8 MiB; after PDF uploads 244.1 to 240.3 MiB (pdfjs loads then anyway). Latency within noise. Owner step: `node cli.ts atrium server`, with brief 10.

## [2026-11-25] todo | Brief 12: The web build prints no warnings

Filed from the owner's ask to fix the build warnings in the most active repos (more than 10 commits outside the corpus
in two days). The web build prints three warnings: the 1,080 kB entry chunk, and two Rollup annotation warnings from zod 4.6.7 that Vite 6 reports. The entry chunk is split with lazy routes and features until no chunk of Atrium's own is over 500 kB; the zod warning is filtered for zod only. Ships with `node cli.ts atrium deploy`.

## [2026-11-26] done | Brief 12: the web build prints no warnings

The routes other than the library home load lazily, and `react`, `base-ui`, `motion` and `zod` each get their own chunk, so the entry chunk drops from 1,080 kB (338 kB gzip) to 291 kB (90 kB gzip) and no chunk is over 500 kB. An `onwarn` handler drops the zod `INVALID_ANNOTATION` warning at its source. Checked on a preview build against the real API: every lazy route, a PDF, an epub and the LaTeX editor open with no failed chunk request. The API's LaTeX tests fail in the build container on a worker path (`config.js`), unrelated. The board was not updated because brief-board was not available in this session. Needs `deploy`. Details: [briefs/done/12-the-web-build-prints-no-warnings.md](briefs/done/12-the-web-build-prints-no-warnings.md).


## [2026-11-29] brief | 13 Discover's own catalog; 14 downloads; 15 gray, not beige

Filed from the owner's reports of 2026-11-29. 13: Gutendex answers 403 (a Cloudflare challenge) to the box on every request, so Discover keeps its own copy of Gutenberg's catalog from the PGLAF mirror. 14: download a library item, or a LaTeX draft as a zip and its PDF. 15: the Light palette's paper turns neutral gray; sepia stays.

Brief 15 was built the same day. The Light and Dark gallery palettes and the light and dark reading themes take
the estate's grays. The page to raised gap is 5.2 (light) and 5.6 (dark) OKLCH points. Sepia, the kind tints,
the PDF cover colours, text and accents stay. The design gate's palette tables in `wiki/design.md` changed
with the code. Shots are in `verify/2026-11-29-gray-not-beige/`. Ships with `node cli.ts atrium deploy`. See
[briefs/done/15-the-page-sits-on-gray-not-beige.md](briefs/done/15-the-page-sits-on-gray-not-beige.md).

## [2026-11-30] done | Brief 13: Discover searches its own copy of the Gutenberg catalog

Gutendex is gone (D64). The API imports Gutenberg's `pg_catalog.csv.gz` from the PGLAF mirror (then gutenberg.org)
into `catalog.db`, a SQLite file beside `library.db` with an FTS5 index over title, authors, subjects and bookshelves;
search, topic, languages, page and sort keep their wire shapes. The copy refreshes at start when a week old, then on an
hourly check; an import builds a new file and renames it into place, and a failed one keeps the old copy and logs one
line. Popular's counts are streamed out of `rdf-files.tar.bz2` monthly; until the first count import Popular sorts by
newest. Adding a book downloads `pg<id>-images-3.epub` from the mirror, then gutenberg.org. The real feed (79,769 books)
imports in 2.8 s with a 158 MB process peak into a 25.8 MB file; the live mirror transfer and the counts tarball could
not finish through this build machine's proxy, so the box's first start is their real run. A real EPUB (book 2) was
added from the mirror through the route. On the build machine `npm run check` fails only on three LaTeX worker test
files (Node 22 there), as on 2026-11-26. Needs `node cli.ts atrium all`. New page:
[wiki/discover.md](wiki/discover.md). Details:
[briefs/done/13-discover-searches-its-own-copy-of-the-gutenberg-catalog.md](briefs/done/13-discover-searches-its-own-copy-of-the-gutenberg-catalog.md).

## [2026-11-30] done | Brief 14: Download a library item or a LaTeX draft

`GET /library/:id/file?download=1` saves the stored file as an attachment named from the title (plus the author for a
book); `GET /latex/:id/pdf?download=1` saves the last good compile; the new `GET /latex/:id/source.zip` saves the
draft's tree. One name helper (`lib/content-disposition.ts`) now serves these and Notes' PDF export, so Romanian
titles survive. The card menu has a Download item, and the editor and the LaTeX list rows a Download menu (PDF
disabled until the first compile). The brief's "detail view" has no home outside the reader and the players, which the
brief keeps off limits, so it is not built. Needs `node cli.ts atrium all`. Details:
[briefs/done/14-download-a-library-item-or-a-latex-draft.md](briefs/done/14-download-a-library-item-or-a-latex-draft.md).

## [2026-12-01] brief | Brief 16: Find the AI tells in Atrium's UI text

Filed from the owner's ask of 2026-12-01 to unslop the UIs, one research brief per project with an interface. It reads the UI text against the unslop skill's patterns, presents the findings in `wiki/ui-text.md`, and puts the proposed changes in a todo for the owner's go. No code changes. See [briefs/done/16-find-the-ai-tells-in-the-ui-text.md](briefs/done/16-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-01] brief | Brief 16 widened to the look

The owner asked for the look as well as the words. The brief now also runs impeccable's detector over the UI source and reads the main screens against its product slop test; a change to an approved look is an Owner call. Its output moves to `wiki/ai-tells.md` and `todos/unslop-the-ui.md`. See [briefs/done/16-find-the-ai-tells-in-the-ui-text.md](briefs/done/16-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-01] done | Brief 16: Find the AI tells in Atrium's UI text and look

Research only. The words: 63 findings (41 Change, 5 Owner, 17 Keep), mostly em dashes in sentences the board never drew.
The look: impeccable's detector found 2 hits on 155 files, and with the hand read 15 findings (8 Change, 7 Keep), among
them the manifest colours still on the old beige. The page is `wiki/ai-tells.md`; the Change rows wait in
`todos/unslop-the-ui.md` for the owner's go. Details:
[briefs/done/16-find-the-ai-tells-in-the-ui-text.md](briefs/done/16-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-02] brief | Briefs 17 to 34: the owner's asks of 2026-12-02

Filed from one long message of the owner's, nothing built. The shell: a user menu at the topbar's right end and a
Settings page that now holds the device storage readout (17). The library: cards fill their row, art scales and the
gaps get a blurred copy of the art (18). Notes: ⋮ row menus, "Root", dragging a note onto a folder, a header card (19);
a folder delete that asks, counts and now deletes what is inside instead of lifting it (20, needs the API). The note
editor: its writing code moves into `apps/web/src/note-kit/` first (21), then a Save button that waits for the server,
a split pen picker and a New page banner (22), a colour wheel (23), portrait and landscape pages (24, needs the API),
and research on a writing assist for Latin letters (25). LaTeX: a ⋮ menu on the list (26); a white source, a
draggable split and a dated "Saved" (27); a preview that fills its pane under an always-visible header (28); file-row
menus, one Export menu and "Publish" renamed "Save to gallery" (29); an Overleaf-style Auto compile switch (30); errors
and warnings in a notifications centre (31). The Jukebox: diagnose why the bot shows offline, read only (32); a
numbered, scrolling queue and playlist without the narrative line (33); research on a light embedded browser (34). Ten
rows of `todos/unslop-the-ui.md` are marked promoted to briefs 22, 29 and 31. See `briefs/todo/`.

## [2026-12-02] done | Brief 32: why the Jukebox said the bot was offline

Read only. Atrium refuses the bot's sign-in with `401 invalid_credentials` at every boot since at least 2026-11-24
19:19 UTC, and the link stays off until the bot restarts, so the Player stopped being seen. The container runs, the
link is configured and Atrium answers. The fix is owner values, so no brief: a dedicated `jukebox` account seeded in the
container, its name and password in just-a-bot's `.env`, then `node cli.ts just-a-bot server`. Evidence and steps are in
`wiki/jukebox.md`, "Why the bot showed offline". Details:
[briefs/done/32-diagnose-why-the-jukebox-says-the-bot-is-offline.md](briefs/done/32-diagnose-why-the-jukebox-says-the-bot-is-offline.md).

## [2026-12-02] done | Brief 17: the topbar has a user menu, and Settings shows this device's storage

A user button at the right end of the band and the phone top bar opens Signed in as, Settings and Sign out; the band
shows on every shell page. The profile switcher lost its Account item. The storage readout left the library for a This
device section on the Settings page (formerly Account). Screenshots and the 360 px check are left to the owner. Details:
[briefs/done/17-the-topbar-has-a-user-menu-and-settings-shows-this-devices-storage.md](briefs/done/17-the-topbar-has-a-user-menu-and-settings-shows-this-devices-storage.md).

## [2026-12-02] follow-up | Brief 17: shots, 360 px check and formatBytes GB

The top bar holds at 360 and 390 px in all three themes (no overflow, no fix); shots are in `verify/2026-12-02-user-menu/`. `formatBytes` now prints GB, with a unit test. See [briefs/done/17-the-topbar-has-a-user-menu-and-settings-shows-this-devices-storage.md](briefs/done/17-the-topbar-has-a-user-menu-and-settings-shows-this-devices-storage.md).

## [2026-12-02] done | Brief 18: library cards fill their row's height, and the artwork scales into the room

Cards in a row share top and bottom edges; the media area grows with the row and art is contained and scaled over a
blurred copy of itself, never cropped. The tiles line in `wiki/design-components.md` follows. Shots in
`verify/2026-12-02-full-height-cards/`. See [briefs/done/18-library-cards-fill-their-rows-height.md](briefs/done/18-library-cards-fill-their-rows-height.md).

## [2026-12-02] done | Brief 19: Notes rows keep their actions in a ⋮ menu, a note drags onto a folder, Notes has a header card

Each row is its name, its details and a ⋮ (`DotsIcon`, now shared in `components/ui/icons.tsx`; the library tile imports
it). Move to… is a dialog with the root called Root. A note drags onto a folder or onto a "Move to Root" zone with a
mouse, with a polite status line; touch and keyboard use the menu. The title and the New folder and New note buttons sit
in one header card, and the band holds none of them. `wiki/design-components.md` and D61's line follow. Shots in
`verify/2026-12-02-notes-rows/`. See [briefs/done/19-note-rows-open-a-menu-and-a-note-drags-onto-a-folder.md](briefs/done/19-note-rows-open-a-menu-and-a-note-drags-onto-a-folder.md).

## [2026-12-02] done | Brief 20: deleting a note folder asks first, counts what goes, and deletes what's inside

`DELETE /note-folders/:id` now deletes the folder, its subfolders and every note in them in one transaction (notes
first); it no longer lifts them to the parent. The web app deletes an empty folder at once and otherwise asks in a
`ConfirmDialog` that counts the notes and folders. The "Note folder" glossary entry follows. Shots in
`verify/2026-12-02-folder-delete/`. See [briefs/done/20-deleting-a-note-folder-asks-first-and-deletes-whats-inside.md](briefs/done/20-deleting-a-note-folder-asks-first-and-deletes-whats-inside.md).

## [2026-12-02] done | Brief 21: the note-writing code lives in the note kit, behind one entry file

The sheet, the toolbar and nib picker, tool state, undo and redo, and SVG and PNG rendering moved from the 1,280-line
`NoteEditor.tsx` into `apps/web/src/note-kit/`, used only through `note-kit/index.ts` (`useNoteKit`, `NoteToolbar`,
`NoteSheet`, `renderPageSvg`, `downloadPagePng`, `BLANK_PAGE`). NoteEditor keeps loading, saving, the title, the stash,
the PDF export and the header. Two dependency-cruiser rules keep the boundary. Before and after shots and a scripted walk
match byte for byte. New page `wiki/note-kit.md` and the glossary's "Note kit". Shots in `verify/2026-12-02-note-kit/`.
See [briefs/done/21-the-note-editor-lives-in-its-own-folder.md](briefs/done/21-the-note-editor-lives-in-its-own-folder.md).

## [2026-12-02] done | Brief 22: the note editor has a Save button that waits for the server, a pen picker you can see, and a New page banner

A Save button in the header (and Ctrl+S) forces a save and shows "Saved" with the server's `updatedAt`; failures read
"Not saved, retrying". The pen is a split control whose chevron opens the nib menu in one click, and picking a nib
selects the pen. The typed tool glyphs are SVG icons. A "New page" banner under the sheet, and the toolbar's plus icon,
insert a page after the current one with its background. `wiki/note-kit.md` follows. Shots in
`verify/2026-12-02-note-editor-chrome/`. See [briefs/done/22-the-note-editor-has-a-save-button-a-clearer-pen-picker-and-a-new-page-banner.md](briefs/done/22-the-note-editor-has-a-save-button-a-clearer-pen-picker-and-a-new-page-banner.md).

## [2026-12-02] done | Brief 23: a colour wheel picks any ink colour after the five presets

A sixth swatch opens a popover with a hand-built colour wheel (pointer, touch, keyboard), a brightness slider and a hex
field that accepts only `#rrggbb`. The pen draws in the picked colour at once; the PDF and PNG show the same colours.
The host keeps the last colour per browser in `localStorage`. The ink swatches got a 44 px phone hit area and the nib
menu's strokes a sheet-coloured backing. `wiki/note-kit.md` follows. Shots in `verify/2026-12-02-ink-wheel/`.
See [briefs/done/23-a-custom-ink-colour-from-a-colour-wheel.md](briefs/done/23-a-custom-ink-colour-from-a-colour-wheel.md).

## [2026-12-02] done | Brief 24: a note page can be portrait or landscape, in the editor and in its exports

Each note page stores `orientation`, portrait by default, so stored notes read unchanged. A "Page orientation" group
beside the page background switches the current page in one undoable step, and new pages copy it. The sheet, the SVG
and the PNG follow `pageAspect(page)`. The PDF draws each page at A4 in its own direction. Landscape is refused, with
the reason as its title, while writing would cross the landscape page's foot. Zoomed in, the New page banner now sits
below the scaled sheet. `wiki/note-kit.md` and the glossary's "Page orientation" follow. Shots in
`verify/2026-12-02-page-orientation/`. See [briefs/done/24-a-note-page-can-be-portrait-or-landscape.md](briefs/done/24-a-note-page-can-be-portrait-or-landscape.md).

## [2026-12-02] done | Brief 24 follow-up — the landscape refusal is visible on touch

The refused Landscape option is `aria-disabled` and pickable, and a pick shows the reason in a `role="status"` line beside the orientation group for 4 seconds, leaving the orientation unchanged. Logic in `note-kit/orientation-refusal.ts`; shot `verify/2026-12-02-page-orientation/after-refusal-touch-390-dark.png`. See [briefs/done/24-a-note-page-can-be-portrait-or-landscape.md](briefs/done/24-a-note-page-can-be-portrait-or-landscape.md).

## [2026-12-02] done | Brief 26: the LaTeX list keeps Download and Delete in a ⋮ row menu, and Delete asks first

Each LaTeX project row shows its title, status and time and one ⋮ menu: Download source (.zip), Download PDF (disabled
until the first compile), Delete. Delete asks first through the shared `ConfirmDialog` and names the library copy that
stays when the project was published. Shots in `verify/2026-12-02-latex-row-menu/`. See
[briefs/done/26-the-latex-list-keeps-download-and-delete-in-a-row-menu.md](briefs/done/26-the-latex-list-keeps-download-and-delete-in-a-row-menu.md).

## [2026-12-02] done | Brief 27: the LaTeX source sits on white, the split drags, "Saved" shows its date

The source pane and its CodeMirror theme use `--paper-raised` (white in Light, the raised surface in Dark and Sepia;
code colours 5.7 to 8.3 to 1 or better in all three). A separator between source and preview drags, uses the keys and
resets on a double click, within 25 to 75 percent, and is kept in `localStorage`. The save state reads "Saved" plus the
file's `updatedAt`. Shots in `verify/2026-12-02-latex-split/`. See
[briefs/done/27-the-latex-source-is-white-the-split-drags-and-saved-shows-its-date.md](briefs/done/27-the-latex-source-is-white-the-split-drags-and-saved-shows-its-date.md).

## [2026-12-02] done | Brief 28: the LaTeX preview fills its pane under an always-visible header card

The preview no longer mounts the library's `PdfReader`. `latex/LatexPdfView.tsx` (react-pdf) scrolls the pages at Fit
width, the pane less 16 px each side, at any split and on the phone. It zooms from 50 to 300 percent of that and
mounts only the pages near the view. It keeps the page through a recompile, a zoom or a split drag. In Dark it inverts
the pages as the reader does. A `paper-raised` header card above it always shows "Preview", "Page N of M" and the zoom
controls, with a `headerEnd` slot for brief 31. `use-preview-reader-isolation.ts` is gone: the preview no longer
touches the reader store, and a library book's position and zoom stay the same after using it. Shots in
`verify/2026-12-02-latex-preview/`. See
[briefs/done/28-the-latex-preview-fills-its-pane-under-an-always-visible-header.md](briefs/done/28-the-latex-preview-fills-its-pane-under-an-always-visible-header.md).

## [2026-12-02] done | Brief 29: LaTeX file rows get a ⋮ menu, Download and Publish share an Export menu

Every file row has an always-visible ⋮ (Make main file, Rename, Delete with a confirm) and loses its accent stripe.
The header's Download and Publish are one filled Export menu (`ExportMenu.tsx`: two downloads, then Save to
gallery…), and "Publish" reads "Save to gallery" in the UI and in two API messages (plus one in `service.ts`); code
names stay. No Settings item: auto compile goes on the Recompile button. Shots in `verify/2026-12-02-latex-menus/`. See
[briefs/done/29-latex-file-rows-and-the-editors-actions-sit-in-menus.md](briefs/done/29-latex-file-rows-and-the-editors-actions-sit-in-menus.md).

## [2026-12-02] done | Brief 30: Compile is a split button with an Auto compile switch

The Compile button copies Overleaf's Recompile: the main part reads Compile, then Recompile once a PDF exists, and
Cancel while one runs. A chevron part opens an Auto compile menu (On, Off), remembered per browser and Off by default.
When On, a source edit idle for 2 s compiles once it is saved. Edits during a compile cause one follow-up after it, so
the editor causes no 409. A 409 from another tab is retried once after 5 s, with no error shown. Checked in the dev
app against real compiles, including a second tab holding the compile. Shots in `verify/2026-12-02-auto-compile/`. See
[briefs/done/30-recompile-has-an-auto-compile-switch.md](briefs/done/30-recompile-has-an-auto-compile-switch.md).

## [2026-12-02] done | Brief 31: LaTeX errors and warnings sit in a bell popover in the Preview header

The panel under the PDF is gone, so the PDF has the pane's full height. A bell at the right end of the Preview header
carries a count badge (danger for errors, neutral for warnings only, none when clean) and opens a popover with the
status line, errors, warnings and notes, and the raw log. A manual compile that fails opens it; an auto compile only
updates the badge. The rows live in `DiagnosticsList`, shared with the save-to-gallery dialog. "Compiled successfully."
is "Compiled." and the error stripe is gone. Badge contrast 6.4 to 11.6 in all three themes. Shots in
`verify/2026-12-02-latex-notifications/`. See
[briefs/done/31-latex-errors-and-warnings-sit-in-a-notifications-centre.md](briefs/done/31-latex-errors-and-warnings-sit-in-a-notifications-centre.md).

## [2026-12-02] done | Brief 33: The Jukebox queue is numbered and scrolls, the playlist scrolls, the bot card keeps its height

The Playlist's narrative line is gone. The Queue shows 1. to 15. in tabular figures and scrolls inside its card; the grid
aligns to the top, so the bot card stays 380 px instead of stretching to the queue. The Playlist scrolls at 60 percent of
the viewport under its filter, with lazy covers in both lists. Checked in all three themes at 1280x800 and 390x844. Shots in
`verify/2026-12-02-jukebox-lists/`. See
[briefs/done/33-the-jukebox-queue-is-numbered-and-scrolls.md](briefs/done/33-the-jukebox-queue-is-numbered-and-scrolls.md).

## [2026-12-02] incident | Brief 35: leaving a book kept the page it was opened at, not the page you were on

**Symptom.** A PDF opened at page 1 and read to page 5 stored `0.125|5`. "Back to library" or the browser's back then
wrote `0.125|1`, and the next visit opened at page 1. An EPUB reopened in the same session went back to its start.
**Cause.** Each reader's open effect set the store location back to `initialLocation` (`PdfReader.tsx:84-85`,
`EpubReader.tsx:227-228` at 9b81c87) while the fraction kept the place read to. Leaving remounts the reader for one
render, because `AppShell.tsx:13` changes shape when the router's location moves before its matches. The remounted
sync then wrote the mismatched pair. d58c7ac had the same fault, so brief 28's viewer was not the cause. A second,
older EPUB fault: the first display of a saved CFI landed one page early, on a full reload too.
**Fix.** 7b3c992: `setLoadedBook`/`setLoadedFile` clear the live location, and the readers open at it
(`openingLocation`). 4d0047f: the EPUB reader displays its opening CFI again once `settledLayout` says the layout is
stable, unless the reader has moved. **Loop:** `apps/web/e2e/progress.spec.ts` on the dev app, PDF and EPUB, leaving
by "Back to library" and by `page.goBack()`, then reopening and reloading. 4 failed before the fixes, 4 passed after,
twice each. See
[briefs/done/35-leaving-the-pdf-reader-keeps-the-page-you-were-on.md](briefs/done/35-leaving-the-pdf-reader-keeps-the-page-you-were-on.md).

## [2026-12-04] research | Brief 25: a writing assist for Latin letters, and brief 36 to build it

The owner's "text writing assist for Latin letters, enabled by a button" is read as handwriting to text (the
controller's call; the owner may overrule it, and the question is on atrium-25). No browser API reads handwriting in
Chrome on Android: the Handwriting Recognition API is ChromeOS-only, ML Kit is native-only, and the Prompt API is
desktop-only. The pick is PaddleOCR's PP-OCRv5 Latin line recognizer, 8.0 MB of ONNX (Apache-2.0) whose alphabet has
ă â î ș ț, on `onnxruntime-web` in a worker. It was measured on IAM, RIMES, UJI pen ink and handwriting fonts against
TrOCR and two more models. Past a 0.85 confidence gate, English pen ink reads at 2.9% CER and Romanian at 10%, with
more than half the diacritics lost; scribbles stay ink. Brief 36 (atrium-36) builds a "Handwriting to text" toolbar
switch on it, loading the model on the first press. See
[wiki/research-writing-assist.md](wiki/research-writing-assist.md) and
[briefs/done/25-research-a-writing-assist-for-latin-letters.md](briefs/done/25-research-a-writing-assist-for-latin-letters.md).

## [2026-12-04] research | Brief 34: no light embedded browser for the Jukebox's music

The owner's idea, a lighter browser on imbatranimOS's pattern to play the music, is read as a second way to play when
the bot is offline. Under that pattern a browser in the OS container fetches the same MP3 the visitor's tab would,
and the Wayland host encodes its sound again as Opus for the one tab that holds the session. That is a transcode on
the box to reach a tab that can play the file itself. The lightest browser that plays sound at the OS's Nix pin,
WebKitGTK, costs about 0.4 GiB per listener (estimated) and 1.2 GiB of disk. Servo's closure there holds no sound
library, and WPE WebKit isn't in Nix's cache. One listener would fit inside the OS's 1 GiB cap and no more, and as part
of Atrium it would be a new container. None is built and no brief is filed. The bot comes back through
brief 32's owner steps. Whether the Jukebox page should play in the visitor's own browser, which in one shape reopens
D57, is a question on atrium-34. See
[wiki/research-embedded-browser.md](wiki/research-embedded-browser.md) and
[briefs/done/34-research-a-light-embedded-browser-for-the-jukebox.md](briefs/done/34-research-a-light-embedded-browser-for-the-jukebox.md).

## [2026-12-04] done | Brief 36: handwriting turns into text when its toolbar switch is on

A "Handwriting to text" switch after the note toolbar's Tool group, the reading the owner confirmed on atrium-25 that
day. While it is on, 1.5 s after the last pen stroke the new strokes are split into lines and read in a module worker
by the vendored PP-OCRv5 Latin recognizer on `onnxruntime-web` 1.31.1. A line read at 0.85 or above becomes a text box,
the rest stays ink with a status line, and one Undo brings the ink back. The model and its runtime (22.9 MB) download
on the first press only, and the service worker keeps them for offline use. On the 24 UJI test lines in the browser,
English read at 1.0% CER on the desktop sheet and Romanian at 8.8%, keeping 21 of 50 diacritics; a line takes about
75 to 85 ms. One Acceptance item is not met: Chrome's renderer grew 229 MB after three conversions against a 200 MB
budget, and it came back only at about 5 s after switching off, in one of two runs. Ready for deploy (`node cli.ts atrium deploy`), then the
owner's phone test. See
[briefs/done/36-handwriting-turns-into-text-when-its-toolbar-switch-is-on.md](briefs/done/36-handwriting-turns-into-text-when-its-toolbar-switch-is-on.md)
and [wiki/note-kit-writing-assist.md](wiki/note-kit-writing-assist.md).

## [2026-12-11] done | Brief 37: Unslop Atrium's UI text and look

The todo's open word and look rows applied: em-dash joins became sentences, "Please" and capital letters fixed, the
playlist stripe, the dropzone's icon tile and the skeleton pulses removed, "Add songs" got the plus icon. The five owner
calls kept today's wording. The API's conversion messages changed too, so the deploy is `all`. See
[briefs/done/37-unslop-the-ui-text-and-look.md](briefs/done/37-unslop-the-ui-text-and-look.md).

## [2026-12-11] done | Brief 38: Indexed reads are narrowed

`noUncheckedIndexedAccess` is on in the base tsconfig and the eslint block that turned `no-unnecessary-type-assertion`
off is gone. About 450 indexed reads in typeset, the API and the web app are narrowed with guards and defaults, no new
`!`. The todo's two items are closed; its react-hooks and import-cycle items stay. Ready for deploy
(`node cli.ts atrium all`). See [briefs/done/38-indexed-reads-are-narrowed.md](briefs/done/38-indexed-reads-are-narrowed.md).

## [2026-12-11] done | Brief 39: dependency install scripts run only when approved

8354815. house-style 1.7.0: `npm ci` fails on an install script `package.json` has not reviewed. root: approved `better-sqlite3@12.11.1`; denied `@swc/core`, `core-js`, `es5-ext`, `esbuild`, `protobufjs`. See [the brief](briefs/done/39-house-style-1-7-0-install-scripts-run-only-when-approved.md).

## [2026-12-12] todo | Briefs 40 to 44 filed: the lowered rules, and three focus rings

From a grill with the owner on the backlog. They chose to pay the lint debt in full: [40](briefs/done/40-the-typesetting-engine-and-the-latex-editor-lose-their-import-cycles.md) breaks the 27 import cycles of the typesetting engine and the LaTeX editor, [41](briefs/done/41-the-latex-editors-react-warnings.md), [42](briefs/done/42-the-readers-react-warnings.md), [43](briefs/done/43-the-last-react-warnings-and-the-rules-are-errors-again.md) fix the 48 React compiler warnings by area, a test before each fix, and the rules become errors again. [44](briefs/done/44-three-controls-show-their-focus-ring.md) brings back three focus rings; the fix the todo named doesn't work, so the brief has the one that does.

## [2026-12-12] todo | Brief 45 filed: security updates: Debian 13 with calibre 8.5, Node 24.24.0 and SQLite

The owner asked for an audit of every dependency, not only npm's, with upgrades where there is a known fault, the end of support or a fix we need. Atrium's image installs calibre from Debian 12, which left regular support on 2026-07-11, and calibre opens book files people upload. [Brief 45](briefs/done/45-security-updates-debian-13-with-calibre-8-5-node-24-24-0-and-sqlite.md) has the versions, the reasons and the checks. The new versions were only resolved in a copy of the lockfile; nothing was installed or changed here.

## [2026-12-12] todo | Brief 46 filed: Node 26.15.0 and npm 11.21.3

The owner asked to move every repo to Node 26, and npm with it. [Brief 46](briefs/done/46-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md) has the files and the versions; it comes after Brief 45. npm 11.21.3 comes with Node 26, and npm 12 waits for Node 27. A trial run in a container passed. No code or version changed here.

## [2026-12-12] research | Spotify through the Jukebox, starting from Soloist

The owner asked how to "connect with spotify and then play music from spotify through the jukebox", starting from
Spotify Soloist. Soloist is a headless Spotify Connect speaker with a local WebSocket for control, not a browser player.
Spotify's Developer Policy III.4 forbids playing one source to several listeners, so Spotify can't go through the
Discord bot. The allowed shapes are Soloist as a speaker on the box with the Jukebox page as its remote, the Web
Playback SDK in each person's tab, and a Web API remote. Each needs Premium. The owner dropped the idea, since Discord
was the point, and kept the page. No brief. See [wiki/research-spotify-soloist.md](wiki/research-spotify-soloist.md).

## [2026-12-14] done | Brief 40: the typesetting engine and the LaTeX editor lose their import cycles

4c51f67, 520fe1f, 1c63157, c88be92. Four types moved to leaf files (`AbortLike`, `DecodedImage`, the math renderer's types, `LatexJumpTarget`) and `font/handle.ts` stopped re-exporting the files that import it. The 27 cycles are gone, and `no-circular` is the house preset's error for the whole repo. Typeset tests 647 as before, no golden file changed. The todo's `.dependency-cruiser.cjs` item is closed. brief-board was not available. No deploy needed. See [briefs/done/40-the-typesetting-engine-and-the-latex-editor-lose-their-import-cycles.md](briefs/done/40-the-typesetting-engine-and-the-latex-editor-lose-their-import-cycles.md).

## [2026-12-14] done | Brief 41: the LaTeX editor's React warnings, 13 fixed

cd55b32, 64758e2. A Playwright walk of the editor (`apps/web/e2e/latex.spec.ts`) came first and passed on the old code; then no ref is touched while rendering and no state is set from an effect, and `SourceEditor` uses `useEffectEvent`. One warning was a real bug: a project renamed in another tab got its old title written back after a refetch. It is fixed and has a spec case. Needs the web deploy. See [briefs/done/41-the-latex-editors-react-warnings.md](briefs/done/41-the-latex-editors-react-warnings.md).

## [2026-12-14] done | Brief 42: the reader's React warnings, 19 fixed

e22039b, 6fad783, ed4d1db, abe0798. A Playwright walk of the reader (`apps/web/e2e/reader-state.spec.ts`) came first and passed on the old code; the progress spec ran after each commit. The bars, the PDF view, search, the version picker, the EPUB view (now keyed on its file) and the read route read no ref while rendering and set no state from an effect. 16 warnings are left, brief 43's. Two older bugs turned up and are written in the brief, not fixed: a converted copy read last does not reopen, and switching versions on the same page does not save the version. brief-board was not available. Needs the web deploy. See [briefs/done/42-the-readers-react-warnings.md](briefs/done/42-the-readers-react-warnings.md).

## [2026-12-14] done | Brief 43: the last 16 React warnings, and the rules are errors again

8215ccd, a3d7edf, 3f4e384, 4355b34, 90faac5. Specs first (`notes-state.spec.ts`, and the Jukebox in its own `jukebox.spec.ts` against a fake of atrium's half), passing on the old code. Notes, the note kit, the motion hooks, opening a book or song, uploads, the player, the Jukebox and Discover no longer touch a ref while rendering or set state from an effect, and the four compiler rules are errors again. One warning was a real bug: a note opened again in the same visit showed the copy from its first open, and new ink saved over the strokes in between. It is fixed and has a spec case. The lowered-rules todo is closed. brief-board was not available. Needs the web deploy. See [briefs/done/43-the-last-react-warnings-and-the-rules-are-errors-again.md](briefs/done/43-the-last-react-warnings-and-the-rules-are-errors-again.md).

## [2026-12-14] done | Brief 44: three controls show their focus ring

fa14be2. `outline-none` left the colour wheel's handle, the note brightness slider and the Move to choices; the slider's thumb also needed `has-focus-visible:`, because the focus lands on the range input inside it. Measured in light, dark and sepia: Tab shows a solid 2 px accent ring, a click shows none. The app's own slider wrapper has the same blind spot in the EPUB settings, written in the brief and not fixed. brief-board was not available. Needs the web deploy. See [briefs/done/44-three-controls-show-their-focus-ring.md](briefs/done/44-three-controls-show-their-focus-ring.md).

## [2026-12-14] done | Brief 45: security updates, Node 24.24.0, Debian 13 and SQLite 3.54.1

2a56e0e, 7894d2e, 5dec6ce. House-style 1.9.0 (synced from its release commit, since no tag was pushed) with eslint 10.17.0 and typescript-eslint 8.75.0; better-sqlite3 13.2.0 with its install script denied; the overrides for the docs' and service worker's build tools; Node 24.24.0 and Debian 13 in the image. `npm audit` went from 52 findings to 2 moderate: the `typedoc` override to minimatch 11 broke the docs build, so that one is accepted in [wiki/dependency-audit.md](wiki/dependency-audit.md) with [a todo](todos/typedoc-keeps-minimatch-10.md). The gate passed on Node 24.22.1 and 24.24.0, the docs build has no broken link, and a saved book opened offline under the built service worker. The image build and the calibre 8.5 comparison wait for the image build after Brief 46; this session's network refuses `deb.debian.org`. brief-board was not available. See [briefs/done/45-security-updates-debian-13-with-calibre-8-5-node-24-24-0-and-sqlite.md](briefs/done/45-security-updates-debian-13-with-calibre-8-5-node-24-24-0-and-sqlite.md).

## [2026-12-14] done | Brief 46: Node 26.15.0 and npm 11.21.3, and the image stays on Debian 12

e553fd5, 6d13043, 372e9b7. `.nvmrc`, `engines` (Node >=26, npm >=11.21.3), `@types/node` 26.6.12 and the image on Node 26.15.0; house-style re-synced to my-personal-skills' latest commit for the same `@types/node`. The gate, the docs build and the web build pass on 26.15.0 with the same tests. The image build for briefs 45 and 46 ran side by side with the old one: calibre 8.5 (Debian 13) converts EPUB to PDF as well as 6.13 but loses chapters turning a PDF into an EPUB (Pride and Prejudice XXVII and XXVIII, four of Nuvele's five story titles), so by Brief 45's rule the image is `node:26.15.0-bookworm-slim`, with [a todo](todos/blocked/calibre-8-5-loses-chapters-from-pdf.md) and `debian@12` accepted in [wiki/dependency-audit.md](wiki/dependency-audit.md). The final image is healthy, runs v26.15.0 and converted a Romanian EPUB to PDF through the API. brief-board was not available. Owner: deploy `atrium` once for both. See [briefs/done/46-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md](briefs/done/46-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md).

## [2026-12-15] blocked | Calibre 8.5's lost chapters: wait for a better calibre

Asked whether to move the image to Debian 13 and accept calibre 8.5's lost chapters, the owner chose to wait (rejected: move now; calibre from its own installer on Debian 13). The todo [calibre-8-5-loses-chapters-from-pdf](todos/blocked/calibre-8-5-loses-chapters-from-pdf.md) waits until Debian ships a calibre that keeps those chapters, or Debian 12's support nears its end (2028-06-30).

## [2026-12-15] todo | Brief 47 filed: the docs site drops TypeDoc

Promoted from the todo of 2026-12-14. typedoc 0.28.20 run on minimatch 11.0.13 against this repo's settings failed the same day (`mini.matchOne is not a function`: its own glob calls it on every subfolder), no minimatch 10.x has the fixes, and nothing more widely used replaces it. Asked, the owner chose to drop typedoc and its packages reference (rejected: waiting for a typedoc release). `npm audit` goes to 0. See [the brief](briefs/done/47-the-docs-site-drops-typedoc.md).

## [2026-12-15] done | Brief 47: the docs site drops TypeDoc

4ec57e8. typedoc, its script, settings and the packages reference page are out; the lockfile lost its 14 entries and nothing else, `npm audit` reports 0 and no minimatch 10.x is left. The docs build and `npm run check` pass with the same tests (647, 216, 18). Owner step: deploy the docs site (`atrium-docs`). See [the brief](briefs/done/47-the-docs-site-drops-typedoc.md).

## [2026-12-20] todo | Brief 48 filed: the jukebox long-poll test stops timing the laptop

Promoted from the todo of 2026-12-15 in the backlog grill of 2026-12-20. The empty long-poll's upper bound goes from 7,000 to 10,000 ms (twice the `wait`), so a busy laptop can't fail it and a server that waits the 20 s maximum still does; the lower bound stays. A fake clock was rejected. See [the brief](briefs/done/48-the-jukebox-long-poll-test-stops-timing-the-laptop.md).

## [2026-12-20] done | Brief 48: the jukebox long-poll test stops timing the laptop

9df3a4e. The empty long-poll's upper bound is 10,000 ms, and the message names both bounds (`waited N ms, expected 4500 to 10000`); the lower bound and the first half of the test are unchanged. The file passes alone (29 of 29) and `npm run check` passes with the same tests (647, 216, 18). A fresh clone needs `.env` at the root before `check:conventions` passes: knip loads `apps/web/vite.config.ts`, which requires `VITE_API_URL`. brief-board was not available. No owner step. See [the brief](briefs/done/48-the-jukebox-long-poll-test-stops-timing-the-laptop.md).

## [2026-12-21] decision | D65: Atrium fetches music itself, into an inbox it imports like an upload

The owner asked to search and download music inside Atrium with yt-dlp and spotify-dl, into "a specific path" Atrium reads, with no new service. This revisits two clauses of D59: the upload is no longer the only way in (the inbox is a second), and ffmpeg goes into the image for audio only. ffmpeg with MP3 instead of keeping YouTube's m4a, the 60-second poll and the pinned yt-dlp are the controller's calls. Lidarr was weighed first and turned down. Checked that day: yt-dlp 2026.12.12 fetches by name (YouTube Music's songs search) and by YouTube link with no cookies, using the image's Node 26 for YouTube's script checks; Debian's ffmpeg adds 219 MB on top of calibre; spotify-dl's release binary doesn't start on Debian 12, its source build does (12 MB), and it needs Spotify Premium and a browser sign-in. See [D65](wiki/decisions.md) and [glossary-fetch.md](wiki/glossary-fetch.md).

## [2026-12-21] todo | Briefs 51-54 filed: the inbox, the yt-dlp fetch, spotify-dl, the music page

[51](briefs/done/51-an-inbox-folder-imported-like-an-upload.md) adds the inbox root and imports what lands there through the upload's own code. [52](briefs/done/52-yt-dlp-fetches-a-song-by-name-or-youtube-link.md) pins yt-dlp and ffmpeg in the image and fetches a song by name or YouTube link from a command (`fetch-music.js`). [53](briefs/blocked/53-spotify-dl-fetches-spotify-links.md) is blocked until the owner's own spotify-dl test passes, one sign-in and one track: the project's last commit is 2025-07-12 and downloads were reported failing in September 2026. [54](briefs/blocked/54-a-music-page-to-search-pick-and-fetch.md), the page to type a name or link, search, pick and fetch, is blocked by the owner, who asked for it last. vps-deploy task 69 adds the inbox to the deployed stack; one `node cli.ts atrium server` deploys 51, 52 and 69 together.

## [2026-12-22] done | Brief 49: the sign-in words, the form and the origin check come from Ward 1.3.0

9027c3c, fc70b7b. Both `vendor/ward/` folders hold ward-auth 1.3.0. The sign-in and account words are the shared set, the sign-in page takes `useSignInForm` and hints an empty field, and a write outside `/auth` from another origin is a 403 logged at `warn`. `npm run check` passes (647, 219, 18). Owner step: `node cli.ts atrium all`. See [the brief](briefs/done/49-the-sign-in-words-the-sign-in-form-and-the-origin-check-come-from-ward-1-3-0.md).

## [2026-12-22] done | Brief 50: house-style 1.10.0, the vendored check and fast check

7844506. `npm run check` and `npm run check:fast` run the scripts house-style ships, and `scripts/check.mjs` and `scripts/check-fast.mjs` are gone. No rule, pin or step changed. No owner step. See [the brief](briefs/done/50-house-style-1-10-0-the-vendored-check-and-fast-check.md).

## [2026-12-22] done | Brief 51: an inbox folder, imported like an upload

db9b762, 49f3f4c, 2022f32, 034207e, 1f1a989. A supported file put in `INBOX_DIR` is imported by the upload's own step with `source: "inbox"` and deleted; what it can't take moves to `rejected/`. `npm run check` passes (647, 225, 18). The deploy waits for brief 52 and vps-deploy task 69, and needs `node cli.ts atrium all`, since an old web client refuses the new source. See [the brief](briefs/done/51-an-inbox-folder-imported-like-an-upload.md) and [inbox.md](wiki/inbox.md).

## [2026-12-22] done | Brief 52: yt-dlp fetches a song by name or YouTube link

33232dc, dd3e351, d1782cd, 5dbd4ad, 21ed8b0, 4e37c88, a7c84c6. `npm run music:fetch` (in the image, `fetch-music.js`) gets one song through the pinned yt-dlp 2026.12.12 and ffmpeg into the inbox, as an MP3 with its tags and cover. A Creative Commons track was fetched for real in the image's base. `npm run check` passes (647, 257, 18). Owner step: `node cli.ts atrium all`, after vps-deploy task 69; it ships brief 51 too. See [the brief](briefs/done/52-yt-dlp-fetches-a-song-by-name-or-youtube-link.md) and [music-fetch.md](wiki/music-fetch.md).

## [2026-12-22] todo | The music fetch: a hard kill and long names

Two gaps from brief 52, in [a todo](todos/a-music-fetch-leaves-nothing-behind-and-takes-long-names.md). `wiki/status.md` has today's test counts and open briefs.

## [2026-12-22] todo | Brief 55 filed: a checked model of notes and conversions, and charts of the main flows

My-personal-skills read this repo for code whose steps can happen in more than one order. What qualifies: saving a note and converting a book. The reading left two suspicions, none run yet. The brief also asks for `docs/user-flows.md` and takes house-style 1.11.0. See [the brief](briefs/done/55-a-checked-model-of-notes-and-conversions.md).

## [2026-12-22] done | Dependencies: Vite, parse5, semver and Playwright moved past their faults

From a dependency audit. `vite` 6.4.5 to 6.4.6 (GHSA-p4f5-76q4-ffq7, critical, the dev server). `parse5` 7.3.0 to 8.1.1 (GHSA-wp8c-jm64-5g84, docs build and tests), with a root override because `cheerio` and others still ask for 7; it also takes `entities` from 6.0.1 to 9.0.0, and the override goes once they ask for 8. `semver` 6.3.1 to 6.3.2 and 7.8.5 to 7.8.6 (GHSA-rfgr-cjwv-66j6). `@playwright/test` 1.61.1 to 1.66.0, because its Chromium was ten majors behind Chrome. `npm run check` passes (647, 257, 18), and the web and docs builds. Browser tests with two workers: 56 pass, 6 fail, 72 skipped; before the update 58 pass and 4 fail. The failures are in the PDF and EPUB reader specs, which share book titles across workers. With one worker only the swipe spec still fails, and it failed the same way before the update. No deploy of its own: it ships with the next one.

## [2026-12-22] todo | Briefs 56 to 65 filed: an improvements sweep

Agents read this repo on 2026-12-22 for faults, dead code and structure, and each finding was read again in the code
before it became a brief. Nothing was built.

- [Brief 56](briefs/done/56-removing-a-book-asks-first.md), Removing a book asks first: one tap in a cover's menu
  deleted a book and its files for everyone.
- [Brief 57](briefs/done/57-an-action-that-failed-says-so.md), An action that failed says so: with the server away,
  delete, rename and new note did nothing, in silence.
- [Brief 58](briefs/done/58-an-open-note-stays-open-when-the-server-blinks.md), An open note stays open when the
  server blinks: a failed refresh in the background replaced an open note or LaTeX project with an error page.
- [Brief 59](briefs/done/59-the-readers-keys-leave-the-buttons-alone.md), The reader's keys leave the buttons alone:
  Space on a button turned the page, and Escape in the page field jumped anyway.
- [Brief 60](briefs/done/60-a-field-does-not-zoom-the-page-on-an-iphone.md), A field does not zoom the page on an
  iPhone: eight kinds of fields were 14 px, and Safari zooms in below 16.
- [Brief 61](briefs/done/61-converting-again-no-longer-deletes-first.md), Converting again no longer deletes first: an
  option nobody uses could lose the converted copy.
- [Brief 62](briefs/done/62-gutenberg-books-take-the-librarys-import-step.md), Gutenberg books take the library's
  import step: a second copy of the import had lost its protection against a kill.
- [Brief 63](briefs/done/63-latex-publishing-leaves-the-routes-file.md), LaTeX publishing leaves the routes file: a
  pure move out of a file of 718 lines.
- [Brief 64](briefs/done/64-a-music-fetch-leaves-nothing-behind-and-takes-long-names.md), A music fetch leaves nothing
  behind and takes long names: from the todo of the same day.
- [Brief 65](briefs/done/65-exports-nobody-uses-go.md), Exports nobody uses go: ten names that appear in no other
  place.

## [2026-12-22] todo | Briefs 66 to 74 filed: a deeper improvements sweep

An agent read this repo and ran it on made-up data, and each finding was checked again in the code before it became a
brief. Nothing was built.

- [Brief 66](briefs/done/66-the-profile-on-screen-gets-the-writes.md), The profile on screen gets the writes: picking
  the default profile now tells the server, and a second tab follows a switch.
- [Brief 67](briefs/done/67-a-latex-file-changed-elsewhere-is-not-overwritten.md), A LaTeX file changed elsewhere is
  not overwritten: a save made from an old copy of a LaTeX file is refused, and the person chooses which text stays.
- [Brief 68](briefs/done/68-an-old-place-does-not-replace-a-newer-one.md), An old reading place does not replace a
  newer one: a downloaded book opens at the newest place, and a place read offline no longer replaces a later one.
- [Brief 69](briefs/done/69-the-readers-bar-fits-on-a-phone.md), The reader's bar fits on a phone: on a phone the
  zoom, the inversion and the scroll switch sit in the reader's settings, and nothing overlaps.
- [Brief 70](briefs/done/70-a-dot-is-kept-and-a-text-box-shows-every-line.md), A dot is kept and a text box shows
  every line: a tap with the pen draws a dot, and a text box in a note grows with its text.
- [Brief 71](briefs/done/71-romanian-letters-stay-in-a-notes-pdf.md), Romanian letters stay in a note's PDF: ș, ț and
  ă are printed in a note's PDF instead of a question mark.
- [Brief 72](briefs/done/72-deleting-a-profile-keeps-its-latex-projects.md), Deleting a profile keeps its LaTeX
  projects: the LaTeX projects of a deleted profile move to the default one, like its notes.
- [Brief 73](briefs/done/73-a-downloaded-document-follows-its-new-version.md), A downloaded document follows its new
  version: a LaTeX document kept for offline reading is fetched again after a new version is published.
- [Brief 74](briefs/done/74-every-book-has-a-name-and-an-empty-file-is-refused.md), Every book has a name, and an
  empty file is refused: a book without a title takes its file's name, and a file of 0 bytes is refused with a reason.

Briefs 56, 57, 59, 60 and 65 were corrected the same day: a note asks before it is deleted, a refused upload shows the
server's reason, the EPUB text's own key handler, four more small fields, and a setting that is gone but still explained.

## [2026-12-22] done | Brief 55: checked models of saving a note and converting a book, and charts of the main flows

7c0ef53 and the commit ending in "(brief 55)". Two skills, `verify-notes` and `verify-conversions`, each hold a TLA+ model that TLC walks in every order, and `npm run check` fails when a file they cover changes without them. Both suspicions were real. An old copy of a note replaces a newer one, and a late Cancel leaves the converted book.

Seven briefs came out of it, 75 to 81, with replays in the repo for 75 to 80, marked as expected failures. No product code changed. `docs/user-flows.md` has the five charts. `npm run check` passes (647, 275, 18). Owner step: say which fix goes first; brief 75 is one line. See [the brief](briefs/done/55-a-checked-model-of-notes-and-conversions.md).

## [2026-12-22] done | Brief 75: going back from one note straight to another shows that note

The commit ending in "(brief 75)". The Notes route kept one editor when the address went from note to note, so the next save wrote the second note's text over the first. Each note now has its own editor. Web deploy only, the owner's. See [the brief](briefs/done/75-going-back-to-another-note-shows-that-note.md).

## [2026-12-22] done | Brief 76: a title typed back to what it was is saved

The commit ending in "(brief 76)". The editor compared each change with the title it was opened with, so typing that title back after a save sent nothing while the page said "Saved". It now compares with the last text it marked. The notes model records this as the code today. Web deploy only, the owner's. See [the brief](briefs/done/76-a-title-typed-back-is-saved.md).

## [2026-12-22] done | Brief 77: every open note keeps its own unsaved copy

The commit ending in "(brief 77)". The browser kept one unsaved copy per note, so a second tab deleted the first one's, and text typed under the "Recovered unsaved changes" banner wasn't kept. Each opening of the editor now has its own copy, and all of them are offered, the newest first. Copies kept before this are still found. Text typed right before the page closes is kept too. Web deploy only, the owner's. See [the brief](briefs/done/77-every-open-note-keeps-its-own-unsaved-copy.md).

## [2026-12-22] done | Brief 78: an old tab doesn't replace a newer note

The commit ending in "(brief 78)". The last save of a note won, so one letter in a tab left open on the laptop replaced what was written on the phone since. A save now names the version it was made from, and the server refuses any other with a 412. The page then asks: "Load that text" shows the other one and keeps yours as a recovered copy, "Keep mine" saves over it. A page with nothing unsaved shows the newer text by itself. The notes model holds with the code of today. API and web deploy, the owner's. See [the brief](briefs/done/78-an-old-tab-does-not-replace-a-newer-note.md).

## [2026-12-22] done | Brief 61: converting again no longer deletes first

The commit ending in "(brief 61)". `POST /library/:id/convert?force=1` deleted the converted book before it asked for a new conversion, so a "busy" answer left the book saying "Ready" without a copy. No page used the option, and it is gone from the route, the service and the web client. An old address that has it answers with the converted book. Deleting the conversion and converting again is the way to do it over. API and web deploy, the owner's. See [the brief](briefs/done/61-converting-again-no-longer-deletes-first.md).

## [2026-12-22] done | Brief 79: a late Cancel leaves no converted book

The commit ending in "(brief 79)". Cancel in the few milliseconds in which a conversion ends was answered with yes, and the converted book was in the library anyway. Deleting the book in that moment left its converted file on the disk, and converting another book at once ran two conversions. Cancel and Delete now wait for that end and take away what came out, and a second conversion looks at the running ones again once it has the slot. A Cancel in the middle answers as fast as before. How a conversion ends has its own page, [conversion-end.md](wiki/conversion-end.md). API deploy only, the owner's. See [the brief](briefs/done/79-a-late-cancel-leaves-no-converted-book.md).

## [2026-12-22] done | Brief 80: a converted book and its status change together

The commit ending in "(brief 80)". A server that stopped in the few milliseconds in which a converted book is added or deleted left the original on "failed" for good, a file nobody could see, or a "Ready" that opened nothing. The row and the status are now one transaction, an empty `.adding` file marks the converted file until they agree, and the server sweeps what is marked before it takes a connection. A start also puts right the books an older server left stuck. The conversions model holds with the code of today. API deploy only, the owner's. See [the brief](briefs/done/80-a-converted-book-and-its-status-change-together.md) and [conversion-end.md](wiki/conversion-end.md).

## [2026-12-23] fix | Deleting a book stops a conversion that was still starting

From a review of briefs 61, 79 and 80. A Convert that waited on its claim when Delete looked started Calibre for a book
that was then gone: nobody could cancel it and the only slot stayed taken. `deleteBookWithArtifacts` looks again after
the row is deleted, and the model (`Converting.tla`, `DeleteBook`) does the same. The flush of kept status writes skips
an entry that was cleared while an earlier one was written; `FlushPending` already re-checked, so the model needed no
change for that. New tests: a deletion that fails, a kept write at a conversion's success, and both fixes. The replay of
"Convert, Delete and another Convert" now expects the first to be started and then stopped, the second to be busy.

## [2026-12-23] done | Brief 58: an open note stays open when the server blinks

The commit ending in "(brief 58)". A read of the open document that failed while the server restarted took the note or the LaTeX editor off the screen, and LaTeX said that the project was not found. The editor now stays, with its text and cursor. A first load that fails says so and offers "Try again", and "not found" is said only for a 404. A note too large to save no longer says that it is retrying. Web deploy only, the owner's. See [the brief](briefs/done/58-an-open-note-stays-open-when-the-server-blinks.md).

## [2026-12-23] done | Brief 59: the reader's keys leave the buttons alone

The commit ending in "(brief 59)". In the reader, Space on a button turned the page instead of pressing it, Alt+Left was swallowed, Escape in the page field jumped to the typed number, and Ctrl+Right in an EPUB's text turned the page. One function now decides for both places. Web deploy only, the owner's. See [the brief](briefs/done/59-the-readers-keys-leave-the-buttons-alone.md).

## [2026-12-23] done | Brief 60: a field does not zoom the page on an iPhone

The commit ending in "(brief 60)". Safari on an iPhone zooms the page at a field with text under 16 px. Every field, and the LaTeX source editor, is 16 px on a phone now; a desktop is unchanged. A note's text box follows the page, as before. Web deploy only, the owner's. See [the brief](briefs/done/60-a-field-does-not-zoom-the-page-on-an-iphone.md).

## [2026-12-23] done | Brief 66: the profile on screen gets the writes

The commit ending in "(brief 66)". Picking the marked profile told the server nothing, and a switch in one tab didn't reach the others, so a person could read and write another one's notes, places and LaTeX projects. The pick now always asks the server, and without a network everything else waits until it has heard. A place is saved for whoever opened the book. In the other tabs an open note or project goes back to its list, and what wasn't saved is offered to its owner. Web deploy only, the owner's. See [the brief](briefs/done/66-the-profile-on-screen-gets-the-writes.md) and [profile-switch.md](wiki/profile-switch.md).

## [2026-12-23] done | Brief 68: an old reading place does not replace a newer one

The commit ending in "(brief 68)". A phone that had read without a network sent its place later, and the server took it as the newest, so every device went back to pages read days ago. A downloaded book also opened at the phone's own place without asking. The phone now says when the place was read, and the server keeps the later one. A downloaded book asks for its place when it opens, for two seconds at most. API and web deploy, the owner's. See [the brief](briefs/done/68-an-old-place-does-not-replace-a-newer-one.md) and [pwa.md](wiki/pwa.md).

## [2026-12-23] fix | A LaTeX document opens where the phone was, and five faults of the profile switch

From a review of briefs 66 and 68. A LaTeX document read without a network went back to the server's older page, or to
the first one: the page is sent now when the document has one version, and stays the phone's when nobody can say which
version it was. The version that arrives after the opening no longer sends the place. A tab that follows a switch tells
the server itself. A song in the dock belongs to the next person from when they open it. A switch whose answer got lost
reads the screen again. The older copies of unsaved LaTeX text are three at most, and give way when the browser is full.
A place that names its profile doesn't wait for the server to hear of a switch, so the last one of a closing page
leaves. Web deploy only, the owner's. See [pwa.md](wiki/pwa.md) and [profile-switch.md](wiki/profile-switch.md).

## [2026-12-23] done | Brief 73: a downloaded document follows its new version

The commit ending in "(brief 73)". A document published from LaTeX and downloaded stayed on its first version for ever, and the reader called it the newest. Opening it asks the server now whether the file changed, takes the new one and replaces the download. Without an answer in three seconds the copy opens. A document that was only still loaded from before had the same fault. Web deploy only, the owner's. See [the brief](briefs/done/73-a-downloaded-document-follows-its-new-version.md) and [pwa.md](wiki/pwa.md).

## [2026-12-23] done | Brief 69: the reader's bar fits on a phone

The commit ending in "(brief 69)". On a phone the search button of a PDF lay under "Zoom out" and the page field was cut off. Below 640 px zoom, "Invert colors" and the paged or scrolled switch are rows in "Reader settings" now, and every button in the bar can be pressed from 360 px up, also with a table of contents. The bar is 896 px wide at most. Web deploy only, the owner's. See [the brief](briefs/done/69-the-readers-bar-fits-on-a-phone.md) and [reader.md](wiki/reader.md).

## [2026-12-23] fix | The page of a downloaded document no longer goes back

From a review of the repair and brief 73 above. The page of a document read without a network was still replaced by an
older one, or by page 1, when the document had more than one version. One rule holds now: a page counts in the version it
was read in, and in no other. The copy says which version it is, in place of the `ETag` of that morning, and the version,
the page and the file to open are decided together from what the server says at that opening. The version menu only shows
and switches. A slow download is joined by the next opening. A page read without a network also goes first when the book
isn't downloaded. A tab that was frozen tells the server only the last switch. Web deploy only, the owner's. See
[pwa.md](wiki/pwa.md).

## [2026-12-23] fix | A book opens where it was read last after its converted copy was open

From a review of the entry above. Each fault was seen in a test first.

- Going from a book to its converted copy and back took the answer of the first opening again: an old page, sent as read
  now, or the PDF in the reader for EPUBs. An answer is for one opening now.
- A page turned in the old file, after the new version had replaced the copy, wrote over the new version's place here.
- A page turned after an opening without the server's word went without its time, and could replace a later one.
- Saving a book for offline reading didn't ask for its place, so it could open at page 1 without a network.
- A version picked at the same page, with as many pages, wasn't told to the server, and in scroll view it wasn't followed.
- A download that was silent for half a minute was ended, a book's too, and the next one began from zero. Silence ends
  none now, as before that entry. An opening joins one that still comes and replaces one that doesn't.

Left, because it needs the API: the page of a deleted version is used in the one that is left. Web deploy only, the
owner's. See [pwa.md](wiki/pwa.md).

## [2026-12-23] todo | Briefs 82 to 87 filed: small repairs in the reader, Discover and the library

From the owner's answers of the same day and from what the reviews of briefs 59, 66, 69 and 73 left. Each point was read
again in the code, and the keys and the resize were measured. Nothing was built.

- [Brief 82](briefs/done/82-a-key-turns-one-page-and-a-resize-keeps-the-place.md), A key turns one page, and a resize
  keeps the place: Page Down moves one page in a book's text, an EPUB stays where it was when the window changes its
  size, and "Go" beside the page field answers a key.
- [Brief 83](briefs/done/83-more-in-discover-adds-books.md), "More" in Discover adds books: the next books come under
  the ones on screen instead of taking their place.
- [Brief 84](briefs/done/84-a-converted-copy-can-be-deleted.md), A converted copy can be deleted: a copy whose file is
  missing, or that came out badly, can be deleted from the page, and the original opens again.
- [Brief 85](briefs/done/85-the-note-tools-fold-away-on-a-phone.md), The note tools fold away on a phone: the tools
  take one row while you write. It waits for the owner's yes to its drawing.
- [Brief 86](briefs/done/86-another-version-of-a-document-opens-at-its-own-page.md), Another version of a document
  opens at its own page: a shorter version no longer cuts the page of a longer one, and a deleted version takes its
  places with it.
- [Brief 87](briefs/done/87-the-page-you-turned-last-wins.md), The page you turned last wins: a late answer, a clock
  that is behind or a change of reader no longer replaces a page read since.

Build order: 84, 86, 87, then 81, whose model describes the code after them; its "Depends on" line says so now.

## [2026-12-23] done | A LaTeX file changed elsewhere is not overwritten (brief 67)

[Brief 67](briefs/done/67-a-latex-file-changed-elsewhere-is-not-overwritten.md). A LaTeX project left open in a tab wrote
its old text over what another device had saved, one letter was enough. A save names the version it was made from now, and
the server refuses it when the file has another text. The editor then asks: "Load that text" keeps yours as a recovered
copy, "Keep mine" keeps the other one. With nothing unsaved it takes a newer text when the window gets the focus. Every
open editor has its own unsaved copy, and two tabs that make a file of one name no longer empty it. Needs the API deploy,
then the web deploy, the owner's. See [latex-saving.md](wiki/latex-saving.md).

## [2026-12-23] done | An action that failed says so (brief 57)

[Brief 57](briefs/done/57-an-action-that-failed-says-so.md). With the server away, "New note" did nothing and a folder's
new name was lost. One rule in `query-client.ts` shows a short message for every change that fails, and a change that
shows its own error opts out. A folder's name stays in its field until it is saved. A refused upload shows the server's
sentence beside the file's name, and no page tells a reader to start the API with a command. Without a network a change
fails at once: it used to wait and was made later, unasked. Web deploy only, the owner's.

## [2026-12-23] unblocked | Brief 85: the owner's yes to the drawing, free to build

The owner answered on 2026-12-23: yes to the drawing as drawn.

- [Brief 85](briefs/done/85-the-note-tools-fold-away-on-a-phone.md): the note tools fold away on a phone. The pictures,
  their README and the sketch they came from are in `design/85-the-note-tools-fold-away-on-a-phone/`, and the brief
  names the drawing.

Moved from `blocked/` to `todo/`.

## [2026-12-23] todo | Brief 88 filed: the MusicBrainz pause counts from the last request let through

`npm run check` failed once in the build of briefs 67 and 57, on `apps/api/test/lookup.test.ts`: two requests that must
be a second apart were measured 908 ms apart. The gate and the test were read; the failure was not reproduced.

- [Brief 88](briefs/done/88-the-musicbrainz-pause-counts-from-the-last-request-let-through.md), The MusicBrainz pause
  counts from the last request let through: a late timer no longer shortens the next pause, and no test in the file
  measures a real second.

## [2026-12-23] done | A converted copy can be deleted (brief 84)

[Brief 84](briefs/done/84-a-converted-copy-can-be-deleted.md). A converted book whose file was gone said "Ready to read as
EPUB", didn't open, and couldn't be converted again. The popover of a finished conversion now has "Delete the EPUB", which
asks first, and the "Couldn't open" page has it too for a copy without a file. That page says "Its file isn't on the
server." when the server answered so, and speaks of the connection only when the download broke off. Web deploy only, the
owner's.

## [2026-12-23] done | Another version of a document opens at its own page (brief 86)

[Brief 86](briefs/done/86-another-version-of-a-document-opens-at-its-own-page.md), four repairs to the reading place. A long
version keeps its page after a shorter one was open. Deleting a version ends the places in it, so nobody opens another
version at that page. A page read after the phone's clock was set back is still sent. A download is done after two seconds
when the server doesn't say where the book was read. Needs the API deploy, then the web deploy, the owner's. See
[pwa.md](wiki/pwa.md).

## [2026-12-23] todo | What the converted-copy and document-version briefs left open

Six things the builder of briefs 84 and 86 saw beside its work: Home may never open the copy of a pair that was read
last, a downloaded book can open at an old page without a network, "Couldn't load the reader" came up twice in six
walks, a page can be marked as sent that wasn't, a document's missing file reads as a dropped connection, and one rule
of brief 84 has no test. In [the todo](todos/what-the-converted-copy-and-version-briefs-left.md).

## [2026-12-24] done | The page you turned last wins (brief 87)

[Brief 87](briefs/done/87-the-page-you-turned-last-wins.md), five races around the reading place. Each was made to fail
first, in a browser.

- **Opening one of a pair** no longer replaces a page turned on another device meanwhile. Its time goes along from before
  the question. That wasn't enough: 1.2 seconds after every opening the reader sends the place it opened at, as read now. For
  one of a pair that write has the same time now.
- **A phone whose clock is behind** no longer loses a page turned after an opening without the server's word. The page
  goes with the phone's time only when the answer about the versions took more than three seconds.
- **An answer about the place that comes late** no longer replaces a page read since, neither for a book just downloaded
  nor when a document's new file comes.
- **A book opened again while the profile changes** opens at the new reader's place, and its pages are theirs.
- **A page that could be neither kept nor sent** is sent once the network is back, or when Home opens.

**Seen and not changed:** the write 1.2 seconds after the opening still replaces a page turned on another device in that
time for every book that isn't one of a pair.

Web deploy only, the owner's. See [pwa.md](wiki/pwa.md).

## [2026-12-24] done | The MusicBrainz pause counts from the last request let through (brief 88)

[Brief 88](briefs/done/88-the-musicbrainz-pause-counts-from-the-last-request-let-through.md). A timer that ended late on a
busy machine made the next pause shorter than the second that MusicBrainz asks for. The gate now lets one caller through at
a time and counts from that moment. No test in `lookup.test.ts` measures a real second any more. Needs the API deploy, the
owner's.

## [2026-12-24] todo | What the reading-place and lookup-pause briefs left open

Six things the builder of briefs 87 and 88 saw and did not change: Home opening the older copy (seen in a browser
now), a page lost for a book that is not one of a pair, a page lost when the tab closes, and tests that read the real
clock. [Todo](todos/what-the-reading-place-and-lookup-pause-briefs-left.md).

## [2026-12-24] done | Brief 56 — removing a book asks first

"Remove" on a cover, "Delete" on a note and the delete of a converted copy whose file is gone ask before anything is sent,
and the focus stays where the thing was. Needs the web deploy.

## [2026-12-24] done | Brief 62 — Gutenberg books take the library's import step

Uploads, inbox files and Gutenberg books enter the library by one step, and a server killed while adding one leaves
nothing the next start doesn't remove. Needs the API deploy.

## [2026-12-24] done | Brief 64 — a music fetch leaves nothing behind and takes long names

A server start removes the folders killed fetches left, and a long title no longer makes a file name Linux refuses.
Needs the `all` deploy.

## [2026-12-24] todo | What the ask-first, import and music-fetch briefs left

Five things seen while briefs 56, 62 and 64 were built and checked, none changed: a "No" where the app says "Cancel",
browser specs outside the gate, a file name that can still grow, a locked parser and two notes for a builder.
[Todo](todos/what-the-ask-first-import-and-fetch-briefs-left.md).

## [2026-12-24] done | Brief 65 — exports nobody uses go

Nine exported names that nothing used are deleted, and the docs name the settings the code reads. Nothing to deploy
on its own. [Brief](briefs/done/65-exports-nobody-uses-go.md).

## [2026-12-24] done | Brief 70 — a dot is kept and a text box shows every line

A tap with the pen or the highlighter leaves a dot, and a text box is as high as its text. Needs the web deploy.
[Brief](briefs/done/70-a-dot-is-kept-and-a-text-box-shows-every-line.md).

## [2026-12-24] done | Brief 71 — Romanian letters stay in a note's PDF

A note's PDF export keeps ă, â, î, ș and ț. Needs the API deploy.
[Brief](briefs/done/71-romanian-letters-stay-in-a-notes-pdf.md).

## [2026-12-24] todo | What the unused-exports, note-marks and note-PDF briefs left

Eight items. The first is a fault: at 390 px a note's "Reset zoom" button lies under the bottom bar.
[Todo](todos/what-the-unused-exports-note-marks-and-note-pdf-briefs-left.md).

## [2026-12-24] done | [Brief 72](briefs/done/72-deleting-a-profile-keeps-its-latex-projects.md): deleting a profile keeps its LaTeX projects

They move to the default profile with the notes, in one transaction with the delete, and the dialog names both. Needs
the API deploy, then the web app.

## [2026-12-24] done | [Brief 74](briefs/done/74-every-book-has-a-name-and-an-empty-file-is-refused.md): every book has a name, and an empty file is refused

A title, author, series or subject of nothing but spaces counts as none. A file of 0 bytes is refused by the upload and
moved to `rejected/` by the inbox. Needs the API deploy.

## [2026-12-24] done | [Brief 83](briefs/done/83-more-in-discover-adds-books.md): "More" in Discover adds books

The next 32 come under the ones already there, the address holds no page, and a page that can't be loaded leaves the
books where they are. Needs the web deploy.

## [2026-12-24] todo | What the profile-delete, empty-file and "More" briefs left

Seven items from briefs 72, 74 and 83: the delete button's words, what an empty upload shows, a search that comes
back with all its pages, and what was not run.
[Todo](todos/what-the-profile-delete-empty-file-and-more-briefs-left.md).

## [2026-12-24] done | [Brief 63](briefs/done/63-latex-publishing-leaves-the-routes-file.md): LaTeX publishing leaves the routes file

Saving to the gallery and deleting a version are in `features/latex/publish.service.ts`, moved line for line, with 26
tests through the routes that passed before and after. `routes.ts` went from 726 lines to 609, not under the 560 the
brief asked for. Seven things that looked wrong are in the outcome note, none repaired. Nothing to see; goes out with
the next API deploy.

## [2026-12-24] decision | Brief 82: in scroll view the anchor is not read on `resized`

The first build of brief 82 measured that `rendition.location.start.cfi`, read on `resized`, is 300 to 850 px early in
scroll view on the first resize. The brief's Decisions now say what to find out and what follows from each answer. The
paged view, the keys in the text and "Go" passed their new specs and are unchanged.
[Brief 82](briefs/done/82-a-key-turns-one-page-and-a-resize-keeps-the-place.md).

## [2026-12-24] todo | Brief 89 filed: the delete button says "Move & delete"

The owner's answer of today: when a profile's work moves to the default profile, the button reads "Move & delete",
whatever moves. [Brief 89](briefs/done/89-the-delete-button-says-move-and-delete.md).

## [2026-12-24] todo | What the LaTeX publishing move found

Eight items from brief 63: six ways a save or a delete that fails leaves something half-done, three of them pinned by
its tests, and two smaller ones. [Todo](todos/what-the-latex-publishing-move-found.md).

## [2026-12-24] done | [Brief 82](briefs/done/82-a-key-turns-one-page-and-a-resize-keeps-the-place.md): a key turns one page, and a resize keeps the place

In scroll view Page Down in a book's text moves one view. An EPUB stays on its line when the window changes its size,
in both views: scroll view reads its own top line, because epub.js names a paragraph's start when the top edge cuts
the paragraph's last line (304 px early in the fixture), and the anchor is shown twice, because the first landing in
a new view is early (33 and 919 px). The hook does not scroll the view itself. "Go" works on a click. Not repaired:
the place saved in scroll view and the place a book opens at there. The numbers are on
[reader-place.md](wiki/reader-place.md). Web only, not deployed.

## [2026-12-24] todo | Briefs 90 and 91 filed, and what the resize brief left

[Brief 90](briefs/done/90-the-docs-build-takes-domutils-through-a-layer-of-our-own.md): six advisories name `domutils`
up to 4.0.2 and no package above it takes the fix; the lockfile takes the fixed 4.1.2 through a 29-line layer, as nine
other lockfiles of the estate did the same day.
[Brief 91](briefs/done/91-a-save-to-the-gallery-that-fails-leaves-nothing-half-done.md): saving a LaTeX project to the
gallery writes four rows and three files one after the other; a failure in the middle leaves some of them. From items
1 to 6 of [what the LaTeX publishing move found](todos/what-the-latex-publishing-move-found.md). Four things brief 82
left are in [a todo](todos/what-the-resize-brief-left.md): two of them are a brief to come, a book in scroll view opens
on the line it was left at.

## [2026-12-24] done | [Brief 90](briefs/done/90-the-docs-build-takes-domutils-through-a-layer-of-our-own.md): the docs build runs on the fixed `domutils`

`npm audit` goes from 33 high findings to 0, with and without dev packages. `domutils` is a link to
`vendor/domutils-compat/`, 29 lines over the fixed 4.1.2 (D66). The docs site builds the same 133 files, byte for byte,
and its search opens a hit. knip and the Dockerfile's two `npm ci` stages know the folder. Not deployed; the next API
deploy carries the new lockfile.

## [2026-12-24] done | [Brief 89](briefs/done/89-the-delete-button-says-move-and-delete.md): the delete button says "Move & delete"

One label for a profile whose work moves to the default one, whatever moves; "Delete" stays where nothing does. Held by
a browser spec of its own. Web only, not deployed.

## [2026-12-24] todo | Brief 92 filed: a book in scroll view opens on the line it was left at

Brief 82 measured two faults of scroll view outside a resize and left them: the saved place can be a paragraph early,
and a place shown once in a new view lands early. [Brief 92](briefs/done/92-a-book-in-scroll-view-opens-on-the-line-it-was-left-at.md)
measures both again, then saves the top line and shows a place twice wherever a fresh view opens on one. From
[what the resize brief left](todos/what-the-resize-brief-left.md).

## [2026-12-24] done | [Brief 85](briefs/done/85-the-note-tools-fold-away-on-a-phone.md): the note tools fold away on a phone

Below 768 px the note editor's toolbar is one row (the tools, the ink in use, "More tools") and a panel over the page
with the colours, the thickness, the pages, the paper and "Handwriting to text", built as drawn. Header and tools take
180 px at 390 (366 before) and the page starts at 204 (390 before); unfolding moves nothing. A touch on the page folds
it, Escape too, and it opens folded every time. From 768 px up no pixel changed. Held by a browser spec of its own;
two older specs that press a folded tool at 390 px wait for one more step. Web only, not deployed.

## [2026-12-24] todo | What the fold brief left, and its two specs unfold first

The two older browser specs that press a folded tool at 390 px now press "More tools" first, and the handwriting spec
folds again before it writes. Six things brief 85 saw and left are in
[a todo](todos/what-the-fold-brief-left.md): no sign of "Handwriting to text" while folded, the black swatch in the
dark theme, three header rows at 360 px, a tap right after a fast stroke, a message over the page's top, and a spec
that times a pause with the wall clock.

## [2026-12-24] done | [Brief 81](briefs/done/81-a-checked-model-of-the-place-kept-offline.md): a checked model of the reading place kept offline

The place of a book that is read on two devices and kept in the browser has a TLA+ model, the `verify-reading-place`
skill, with thirteen configs and two replay files. Today's code breaks "the place you read last wins" in two ways, and
both are replayed on the real code: Home's kept list writes the place from before over a page that was just sent, and
of two page turns on a slow network the server keeps the earlier one. The other two rules hold. No product code
changed, and nothing is deployed.

## [2026-12-24] todo | Briefs 93 and 94 filed: the two ways an older place wins

[Brief 93](briefs/done/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md) gives
`refreshOfflineSnapshots` only a list that has just come, and asks for the list again when a write is answered.
[Brief 94](briefs/done/94-the-page-turned-last-wins-when-its-write-arrives-first.md) lets the server know which page
turn of which device it holds: a migration and two new fields of the progress write. Both fixes hold in the model of
brief 81; waiting for the write before it, the obvious repair of the second, does not.

## [2026-12-24] done | [Brief 93](briefs/done/93-the-list-home-kept-does-not-replace-a-page-that-was-sent.md): the list Home kept does not replace a page that was sent

Three repairs in the web app, each with a browser spec that failed first. Home hands the places kept in the browser
only a list that came from the server while it is on the screen. A list that is on its way when a write of a place is
answered is dropped and asked for again, before the place is marked as sent. An answer for a page is taken once. The
answer that is taken twice, which the model of brief 81 had as a suspicion, was replayed: it fails once the kept list
no longer rewrites the record first. The model's `today` configs have the fixed values, `today-list` holds, and
`kept-list` keeps the old list. One way an older place wins is left, brief 94's. Web only, the owner deploys.


## [2026-12-24] brief | Brief 95 filed, brief 94 amended, and what the kept-list brief left

Since brief 93 every page turn that is sent fetches the whole library list, because the reader holds that list itself.
[Brief 95](briefs/done/95-a-page-that-is-sent-no-longer-fetches-the-whole-library.md) corrects the kept lists from
the write's answer and fetches nothing, and closes the first-fetch hole brief 93 named. Brief 94 is amended: its count
of page turns is the device's, kept beside its id, because three writers replace a place's record without its fields.
Four smaller things are in [a todo](todos/what-the-kept-list-brief-left.md).

## [2026-12-24] done | [Brief 95](briefs/done/95-a-page-that-is-sent-no-longer-fetches-the-whole-library.md): a page that is sent no longer fetches the whole library

Where an answer to a write of a place is taken, the web app no longer asks for the reader's lists. It drops a list
that is on its way, its first fetch too, puts the answer's row into every list it keeps, with the time the list came,
and marks the lists as old. Only a list that was dropped while it is drawn is asked for again. Five page turns that are
sent ask for the list as often as none does (2 times each, where it was 8 and 3). The first-fetch hole that brief 93 named was
replayed and is closed. Three browser specs, each rule broken once and caught. The checked model's step drops and
corrects, and its fourteen configs give the recorded results. Web only, the owner deploys.

## [2026-12-24] todo | Two more things the kept-list briefs left

After brief 95, [the todo](todos/what-the-kept-list-brief-left.md) gains two items: a book with another format has two
rows in a kept list and an answer corrects one of them, and one case of `reading-place.spec.ts` measures an opening
against a time limit that a busy machine misses.

## [2026-12-24] done | Brief 94: the page turned last wins when its write arrives first

A browser makes an id once and counts the pages it turns, in one record among the places it keeps
(`countPageTurn` in `apps/web/src/lib/offline-store.ts`). Every write of a page carries `device` and `turn`, and
`reading_progress` keeps both (a migration, two columns that may be empty, no row changed). From the device its row
is from, `upsertProfileProgress` takes only a higher count, whatever the times say; from another device, or without
the two fields, the times decide as before. The count is the browser's and not the place's record's: with it in the
record, a page turned after the server's place replaced the record was lost, and two specs show it. The write on the
way out of the reader goes with a count that an earlier transaction held back and wrote down as used, or with none. The checked model's `today` configs have the new
server, and all fifteen give their recorded result. The API is deployed first, then the web app; the other order
breaks nothing. [The brief](briefs/done/94-the-page-turned-last-wins-when-its-write-arrives-first.md),
[pwa.md](wiki/pwa.md).

## [2026-12-24] todo | Three things the read of brief 94 found

An auditor read brief 94's migration and its tests before the push, and the migration was tried on a throwaway
database with invented rows: every row was the same before and after, also at a second start and after going back and
forward again. Three things are left, items 8 to 10 of
[the kept-list todo](todos/what-the-kept-list-brief-left.md): a second page on the way out goes without a count, a
start that stops between a migration's commit and its record can't start again, and the API from before a migration
doesn't start on a database that ran it.

## [2026-12-25] done | Brief 92: a book in scroll view opens on the line it was left at

The place saved in scroll view is the top line. epub.js named the start of a paragraph whose last line was cut by the
top edge, 304 px early in the fixture. One function answers where the reader is for the store and for the resize hook
(`placeNow` in `apps/web/src/reader/epub/epub-place.ts`), and react-reader is given the place once per view, because it
shows every place it is given. Opening was exact and is as it was. The toolbar's switch showed the place the book was
opened at, or showed its place once and early; it now shows the place each view opens at, twice. A page turned right
after a resize was undone; it now waits until the kept place is shown. Dropping the kept place instead, as the brief
said, turned the book to its next chapter. Web only, the owner deploys.
[The brief](briefs/done/92-a-book-in-scroll-view-opens-on-the-line-it-was-left-at.md),
[reader-place.md](wiki/reader-place.md).

## [2026-12-25] done | Brief 91: a save to the gallery that fails leaves nothing half-done

Saving a LaTeX project to the gallery writes its files first and then every row in one transaction
(`savePublishedVersion` in `apps/api/src/db/publish-store.ts`, a new file: in `latex-store.ts` it would close an import
cycle with `profiles-store.ts`). A step that fails takes the files back, each on its own, the library file goes back to
the PDF of the version before, and the caller gets the first error. Nothing answers as failed once the rows are in.
Deleting one of several versions takes its rows in one transaction and then its files, and a file that can't be
removed is logged and doesn't fail the delete. Deleting the only version is deleting the book, counted inside the
transaction. No migration, and a save or a delete that works answers as before. Items 1 to 6 of
[the todo](todos/what-the-latex-publishing-move-found.md) are closed. The API is the owner's to deploy.
[The brief](briefs/done/91-a-save-to-the-gallery-that-fails-leaves-nothing-half-done.md), [latex.md](wiki/latex.md).

## [2026-12-25] maintenance | ward-auth 1.4.0

`apps/api/vendor/ward/` and `apps/web/vendor/ward/` hold ward-auth 1.4.0, byte for byte the libraries repository's copy.
No code of Atrium changed: its one public route is named by its pattern. It deploys with the next change.

## [2026-12-25] todo | Briefs 96 to 118 filed: the open todos become briefs

The owner had the Backlog's open todos read on 2026-12-25 and asked for every item to be built, with two rules: stored
data stays as it is, and a person sees no difference without an approved drawing. Each item was checked again in the
code before it became a brief. Nothing was built.

- [Brief 96](briefs/done/96-a-page-is-marked-as-sent-by-its-count.md), A page is marked as sent by its count, not by
  the phone's clock: an answer marks a kept page as sent only when it is for that page turn.
- [Brief 97](briefs/done/97-a-page-turned-elsewhere-stays-when-any-book-opens.md), A page turned on another device
  stays when you open the book: opening any book goes with the time the server was asked, so a page turned elsewhere
  since stays.
- [Brief 98](briefs/done/98-both-rows-of-a-pair-follow-a-sent-page.md), Both formats of a book show the page you just
  read, also without a network: a kept list takes a sent page for both formats of a book.
- [Brief 99](briefs/done/99-every-page-on-the-way-out-has-its-count.md), Every page you leave by has its own count: a
  browser holds back eight counts, so a second page on the way out has one too.
- [Brief 100](briefs/done/100-a-browser-behind-the-server-counts-on-from-it.md), A browser put back from a backup
  keeps the pages you turn: a browser whose count is behind the server's counts on from it and sends its page again.
- [Brief 101](briefs/done/101-a-page-of-an-older-version-outlives-the-tab.md), A page read in an older version of a
  document is kept when the tab closes: a page that can't be kept as the copy's place has a record of its own until it
  is sent.
- [Brief 102](briefs/done/102-home-opens-the-format-you-read-last.md), Home opens the format you read last: a book
  with a converted copy opens in the format that was read last.
- [Brief 103](briefs/done/103-closing-a-book-while-it-starts-breaks-nothing.md), Closing a book while it starts no
  longer breaks the next one: an EPUB closed before its first page is drawn no longer takes the reader down.
- [Brief 104](briefs/done/104-a-missing-version-file-says-so.md), A document whose file is gone says so: a document's
  missing version file has the sentence a book's missing file has.
- [Brief 105](briefs/done/105-a-scroll-right-after-a-resize-is-kept.md), A scroll right after the window changes its
  size is kept: what the reader scrolls while a resize settles is added to the kept place.
- [Brief 106](briefs/done/106-a-start-that-stopped-between-two-steps-starts-again.md), A server stopped in the middle
  of an upgrade starts again by itself: a migration that ran and wasn't noted yet runs again without an error.
- [Brief 107](briefs/done/107-an-older-server-starts-on-a-newer-database.md), The server from before an upgrade can be
  put back: the server starts on a database that has a migration it doesn't know.
- [Brief 108](briefs/done/108-the-version-routes-are-a-plugin-and-publish-takes-a-logger.md), Saving to the gallery
  has its own routes and doesn't know the request: the three version routes are a plugin of their own, and the publish
  service takes ids and a logger.
- [Brief 109](briefs/done/109-an-empty-catalog-download-tries-the-next-source.md), An empty download from Project
  Gutenberg tries the next source: an empty EPUB from one Gutenberg source is asked for at the next one.
- [Brief 110](briefs/done/110-a-test-run-can-leave-the-catalog-alone.md), A test server can start without fetching the
  catalog: CATALOG_REFRESH=off starts the server without fetching the Gutenberg catalog.
- [Brief 111](briefs/done/111-a-fetched-songs-name-always-fits.md), A fetched song's file name always fits: a fetched
  song's name is cleaned before it is cut, so it never passes 255 bytes.
- [Brief 112](briefs/done/112-the-tests-no-longer-measure-the-machine.md), The tests no longer fail because the
  machine is slow or its clock steps: nine tests wait for the thing or fix the clock and no longer time the machine.
- [Brief 113](briefs/done/113-the-raw-html-parser-moves-to-9-2-2.md), The raw HTML parser moves to 9.2.2:
  hast-util-raw moves to 9.2.2, which reads raw HTML with the forced parse5 8.
- [Brief 114](briefs/done/114-a-question-in-the-jukebox-is-answered-with-cancel.md), waits for its drawing, Every
  question that can be called off says Cancel: the Jukebox and the version picker say Cancel where they said No.
- [Brief 115](briefs/done/115-the-folded-tools-show-that-handwriting-to-text-is-on.md), waits for its drawing, The
  folded note tools show that handwriting to text is on: folded, the note tools show that handwriting to text is on,
  and a message no longer covers the page.
- [Brief 116](briefs/done/116-the-black-ink-has-an-edge-in-the-dark.md), waits for its drawing, The black ink can
  be seen in the dark theme: each ink swatch lies on a disc in the paper's colour.
- [Brief 117](briefs/done/117-the-note-header-has-two-rows-at-360-px.md), waits for its drawing, The note header
  has two rows on a small phone too: at 360 px the note's Save button is in the second row and no longer in a third.
- [Brief 118](briefs/done/118-reset-zoom-stands-above-the-bottom-bar.md), waits for its drawing, The Reset zoom
  button of a note can be pressed on a phone: a note's Reset zoom button stands above the bottom bar.

## [2026-12-25] done | Brief 96: a page is marked as sent by its count, not by the phone's clock

When the phone's clock was set back between two page turns, the answer for the first marked the second as sent, and
the second was lost if it couldn't be sent at once. `markLocalProgressSynced` now takes the page turn the answer is for
and leaves a record of another page turn alone; where either has no count the times decide, as before. Seen to fail in
three ways in the browser first. One edge is new on [pwa.md](wiki/pwa.md): after a write without a count the server goes
by the times. Item 3 of [the kept-list todo](todos/what-the-kept-list-brief-left.md) is closed. Web only, the owner
deploys. [The brief](briefs/done/96-a-page-is-marked-as-sent-by-its-count.md). An older race was found on the
way and is [a todo](todos/a-list-that-is-being-handed-over-replaces-a-page-just-sent.md).

## [2026-12-25] done | Brief 97: a page turned on another device stays when you open the book

A second after a book opens the reader sends the place it opened at. That write counted as read now, so it replaced a
page turned on another device in that second. Since 2026-12-24 one of a converted pair sent the time at which the server
was asked instead, and now every book does. The first page turn counts as read now, as before. The price: with a phone
clock behind the last reading an opening alone leaves the time of that reading as it was. The second item of
[the reading-place todo](todos/what-the-reading-place-and-lookup-pause-briefs-left.md) is closed. Web only, the owner
deploys. [The brief](briefs/done/97-a-page-turned-elsewhere-stays-when-any-book-opens.md), [pwa.md](wiki/pwa.md).

## [2026-12-25] done | Brief 98: both formats of a book show the page you just read, also without a network

A book and its converted copy have one row in Home's list, with the place of the two that was read later. When a page
was sent, the kept list took the answer by its id only: an answer for the copy changed no row, and one for the original
could put an older page over the copy's. `rowAfter` in `use-progress-sync.ts` now goes by the server's rule, so the kept
row says what the next list will say. Each case compares the two. Item 5 of
[the kept-list todo](todos/what-the-kept-list-brief-left.md) is closed. Web only, the owner deploys.
[The brief](briefs/done/98-both-rows-of-a-pair-follow-a-sent-page.md), [pwa.md](wiki/pwa.md).

## [2026-12-26] done | Brief 99: every page you leave by has its own count

The page a book is left by is sent at once, with a count that was held back for it. Only one was, so a second page left
in the same moment went without, and a slow write from before it could replace it. The browser holds eight back now, in
the same record and the same transaction, and two tabs never get the same one. After the eighth a write goes without a
count, as before. Five assertions and one title of `progress.replay.spec.ts` counted on one and say eight now. Item 8 of
[the kept-list todo](todos/what-the-kept-list-brief-left.md) is closed. Web only, the owner deploys.
[The brief](briefs/done/99-every-page-on-the-way-out-has-its-count.md), [pwa.md](wiki/pwa.md).

## [2026-12-25] approved | Briefs 114 to 118: the owner's yes to the drawings

[114](briefs/done/114-a-question-in-the-jukebox-is-answered-with-cancel.md),
[115](briefs/done/115-the-folded-tools-show-that-handwriting-to-text-is-on.md),
[116](briefs/done/116-the-black-ink-has-an-edge-in-the-dark.md),
[117](briefs/done/117-the-note-header-has-two-rows-at-360-px.md) and
[118](briefs/done/118-reset-zoom-stands-above-the-bottom-bar.md) are free to build. The pictures are in `design/`, one
folder for each. What the drawings showed is in the briefs: the longer word needs two widths, a message must not move
the page while somebody writes, and a thin edge does what a disc of paper did.

## [2026-12-26] done | Brief 100: a browser put back from a backup keeps the pages you turn

A browser counts the pages it turns, and the server takes only a higher count from it. After its data was put back from
an older copy its pages were refused until it had caught up, and nobody saw it; the second of two tabs on one book lost
a page the same way. The answer to a progress write now says the count of the place the server has, to the browser that
place is from and to no other. The browser counts on from there and sends the page once more, only when it is still the
one kept here and was read after the server's place. An older server or web app goes on as before. Item 7 of
[the kept-list todo](todos/what-the-kept-list-brief-left.md) is closed. Server and web, the owner deploys both.
[The brief](briefs/done/100-a-browser-behind-the-server-counts-on-from-it.md), [pwa.md](wiki/pwa.md).

## [2026-12-26] done | Brief 101: a page read in an older download is kept when the tab closes

A document that is open without a network can get another version as its download, from a second tab. A page turned after
that was only in memory, because the place kept here belongs to the new copy, and closing the tab lost it. It has a
record of its own beside that place now, until it is sent or doesn't count any more, and only sending it reads it. The
place in the copy goes first, so a later page there still wins. No upgrade of the browser database, and no other record
is touched. An item of [the todo](todos/what-the-reading-place-and-lookup-pause-briefs-left.md) is closed. Web only, the
owner deploys. [The brief](briefs/done/101-a-page-of-an-older-version-outlives-the-tab.md),
[document-versions.md](wiki/document-versions.md), split off [pwa.md](wiki/pwa.md).

## [2026-12-26] done | Brief 106: a server stopped in the middle of an upgrade starts again by itself

Knex records a migration after its transaction is in. A server stopped between the two ran it again at the next start,
failed on "duplicate column name" and stayed down. The jukebox's migration and the three that add columns look first
now, and the rule on [api-layering.md](wiki/api-layering.md) says so for every later one. The test replays the stop for
the whole list. It found a fifth, the Ward cutover, which only a new database can meet: item 11 of
[the kept-list todo](todos/what-the-kept-list-brief-left.md). No row and no schema changes. Server only, the owner
deploys. [The brief](briefs/done/106-a-start-that-stopped-between-two-steps-starts-again.md).

## [2026-12-26] done | Brief 107: the server from before an upgrade can be put back

Knex refused to start when the database knew a migration that the code didn't, so a bad release couldn't be taken back
by putting the old image up. `disableMigrationsListValidation` leaves that comparison out. The tree from before the
newest migration was refused on a database that has it, and with the setting it signs in, lists the books and saves a
place. The rule it rests on is on [api-layering.md](wiki/api-layering.md): a migration only adds. It holds from this
version on. Server only, the owner deploys. [The brief](briefs/done/107-an-older-server-starts-on-a-newer-database.md).

## [2026-12-26] done | Brief 108: saving to the gallery has its own routes and doesn't know the request

A move. The three routes for saving a project and for its versions are in `features/latex/publish.routes.ts`, a plugin
of their own, and `publishProject`, `deleteVersion` and `writeLibraryCover` take ids and a logger where they took the
whole request. Nineteen steps on scratch servers gave the same answers, rows, files and log lines as before. One case
is new in `latex-compile.test.ts`: a save waits its turn when another project of the account compiles. Items 7 and 8 of
[the publishing todo](todos/what-the-latex-publishing-move-found.md) are closed. Server only, the owner deploys.
[The brief](briefs/done/108-the-version-routes-are-a-plugin-and-publish-takes-a-logger.md).

## [2026-12-26] done | Brief 109: an empty download from Project Gutenberg tries the next source

A source that sent an empty file counted as having served the book. The second source was never asked, and the card in
Discover said that Project Gutenberg couldn't be reached. An empty file is a failure of its source now. When every
source sends one, the answer is 422 "This file is empty." and the card says "Import failed." Both sentences were
there before. Item 5 of [the todo](todos/what-the-profile-delete-empty-file-and-more-briefs-left.md) is closed. Server only, the
owner deploys. [The brief](briefs/done/109-an-empty-catalog-download-tries-the-next-source.md),
[discover.md](wiki/discover.md).

## [2026-12-26] done | Brief 110: a test server can start without fetching the catalog

A server on an empty data folder fetches the whole Project Gutenberg catalog when it starts. `CATALOG_REFRESH=off` leaves
that out, and the hourly check too; a copy that is there is still opened and searched. A value that is neither `on` nor
`off` stops the start and names the setting. Unset, nothing changes. Item 7 of
[the todo](todos/what-the-profile-delete-empty-file-and-more-briefs-left.md) is closed. Server only, the owner deploys.
[The brief](briefs/done/110-a-test-run-can-leave-the-catalog-alone.md), [discover.md](wiki/discover.md).

## [2026-12-26] repair | Brief 106: a server killed in the middle of an upgrade starts again

The first build covered a migration whose record couldn't be written, not a kill. A killed process also leaves Knex's
lock on, and the next start stopped with "Migration table is already locked" before it reached the new checks. The
server's start frees a lock it finds now and logs one warning; `seed:user` doesn't. A test kills a process with SIGKILL
at that point, and so did a run on a scratch server. No row changes but Knex's own. Server only, the owner deploys.
[The brief](briefs/done/106-a-start-that-stopped-between-two-steps-starts-again.md), [api-layering.md](wiki/api-layering.md).

## [2026-12-26] note | Brief 107: what putting an older server back doesn't cover

[api-layering.md](wiki/api-layering.md) names three limits now. An image from before the setting refuses. One from before
a newer sign-in library is refused by that library, which checks its own schema. And an older server doesn't write a
newer column, so a row it updates keeps the old value there. "A migration only adds" is a rule from here on; four older
ones drop or delete. Words only. [The brief](briefs/done/107-an-older-server-starts-on-a-newer-database.md).

## [2026-12-26] repair | Brief 110: the API's tests don't depend on the shell's `CATALOG_REFRESH`

With the setting on `off` in the shell, three tests of the catalog's refresh failed. The test setup pins it to `on`, as it
does the other settings. Tests only, nothing to deploy. [The brief](briefs/done/110-a-test-run-can-leave-the-catalog-alone.md).

## [2026-12-26] todo | Two small ends of the migration lock

The review of brief 106's repair left two notes, both read in the code and neither seen: the account script can meet a
server that frees its lock, and the warning about a freed lock is lost when the start fails after it. Items 12 and 13 of
[the list](todos/what-the-kept-list-brief-left.md).

## [2026-12-26] done | Brief 102: Home opens the format you read last

A book with a converted copy opened as the original, at its own older page, also right after reading on in the copy. The
reader page asks the server for both by id now, each with its own place, and opens the one that was read last. A switch
in the open reader holds. The copy that opens gets its own address, so "Show original" works after it. When the server
doesn't say, the book that was asked for opens. One case of the reading-place file goes to the original through "Show
original", because its address opens the copy now. Web only, the owner deploys.
[The brief](briefs/done/102-home-opens-the-format-you-read-last.md), [conversion.md](wiki/conversion.md).

## [2026-12-26] done | Brief 103: closing a book while it starts no longer breaks the next one

"Couldn't load the reader" came up when an EPUB was closed in the moment between two steps of epub.js's start, in 7 of 20
walks on the code from before brief 102. Such a rendition empties its queue and lets go of its manager now, and it was 0
of 20. A spec closes a book after each of its first steps, in both views. Web only, the owner deploys.
[The brief](briefs/done/103-closing-a-book-while-it-starts-breaks-nothing.md).

## [2026-12-26] done | Brief 104: a document whose file is gone says so

The reader blamed the connection when the file of a document's version was gone from the server. It says "Its file isn't
on the server." now, as it does for a book. Two browser specs hold both sentences, and a third one holds that deleting a
converted copy asks for the list again before its question ends. The model of the reading place ran and was synced.
Web only, the owner deploys. [The brief](briefs/done/104-a-missing-version-file-says-so.md).

## [2026-12-26] done | Brief 105: a scroll right after the window changes its size is kept

In scroll view a wheel or a finger's drag in the first third of a second after a resize was undone whole, when the reader
showed its kept place again. What the reader scrolls in that time is added up now and done again from that place: 300 px
stay 300 px at every moment measured. A finger that is down is waited for. Three specs hold it, and the numbers are on
[reader-place.md](wiki/reader-place.md). Item 5 of [the resize todo](todos/what-the-resize-brief-left.md) is closed. Web
only, the owner deploys. [The brief](briefs/done/105-a-scroll-right-after-a-resize-is-kept.md).

## [2026-12-26] repair | Brief 67: a browser spec of the LaTeX editor holds today's rule

"Stays open, with its text, files and cursor, when a second load fails" was written when the editor never read its open
file twice. Since brief 67 it reads it again when the window comes back, so the case counted one request too many. It
expects that one read now, and a new case holds that the window's focus reads nothing while the file has unsaved text.
Tests only, nothing to deploy.

## [2026-12-26] done | Brief 111: a fetched song's file name always fits

A song whose title is full of `:` and `/` couldn't be fetched: yt-dlp replaces such characters by longer ones after the
name is cut, and the disk refused the name. They become `_` before the cut now. Tried with the pinned yt-dlp on made-up
songs from the same machine: 166 bytes, and the whole title in the library. API only, the owner deploys the server.
[The brief](briefs/done/111-a-fetched-songs-name-always-fits.md), [music-fetch.md](wiki/music-fetch.md).

## [2026-12-26] done | Brief 113: the raw HTML parser moves to 9.2.2

`hast-util-raw` 9.1.0 was written for `parse5` 7 and dropped the text that ends a raw HTML block, because `parse5` 8 is
forced here. 9.2.2 keeps it. One entry of the lockfile changed. The 50 built pages are the same but for empty lines in
front of the tables. The docs site's deploy is the owner's.
[The brief](briefs/done/113-the-raw-html-parser-moves-to-9-2-2.md).

## [2026-12-26] done | Brief 112: the tests no longer measure the machine

Nine test files compared times from the machine's clock, which steps on this kind of machine, or gave a slow machine a
fixed time. They use a clock that doesn't step now, one fixed time, or the browser's clock moved by hand
(`apps/web/e2e/stopped-clock.ts`). Each was broken once and failed. A document opens its copy after two seconds when the
server says nothing, and after three when only the new file doesn't come: the old test had room for both, and there is one
for each now. Tests only, nothing to deploy. One flaky case of `reading-place.spec.ts` stays, with what is known of it in
[the brief](briefs/done/112-the-tests-no-longer-measure-the-machine.md).

## [2026-12-26] todo | Brief 119 filed: a page that is sometimes not sent

The flaky case that brief 112 left is a brief of its own:
[brief 119](briefs/done/119-a-page-turned-behind-a-late-answer-is-sent-every-time.md). A page turned while the answer for
the one before is on its way didn't reach the server in 3 of 36 runs alone. For one browser the server goes by the count of page
turns and not by the times, so the stepping clock doesn't explain it. The brief shows the fault first, then mends the test
or the reader, whichever is wrong.

## [2026-12-26] done | Brief 119: a page turned behind a late answer is sent every time

A page that was turned without a network stayed on the phone when the network came back a moment before Home's try to send
it had failed: `online` was given the run that was under way, and nothing set off another. One of the three flaky cases
met that in 10 of 50 runs. A call that comes during a run sets one more off after it now, and the model of the reading place
has a fourth rule for it. Another of the three cases failed once in 92 because the server's clock stepped back between two
pages. That case no longer measures it, and is as strict as it was. The owner deploys web and server (`all`).
[The brief](briefs/done/119-a-page-turned-behind-a-late-answer-is-sent-every-time.md), [pwa.md](wiki/pwa.md).

## [2026-12-26] done | Brief 114: every question that can be called off says Cancel

The Jukebox and a document's list of versions said "No" where every other question says "Cancel". They say "Cancel" now.
The list is 32 px wider, so "Version 2" stays on one line, and a song's title keeps at least 160 px beside the question: at
412 and 430 px it was squeezed into a column of letters. The built page is the drawing, pixel for pixel. The owner deploys
the web app. [The brief](briefs/done/114-a-question-in-the-jukebox-is-answered-with-cancel.md).

## [2026-12-26] done | Brief 115: the folded note tools show that handwriting to text is on

On a phone the button "More tools" is in the accent colour with a dot while "Handwriting to text" is on, and its name says
it. A message of the tools takes the gap above the page, 32 px for two lines, so it covers nothing and moves nothing, also
while a line is being written. The built page is the drawing, pixel for pixel. The owner deploys the web app.
[The brief](briefs/done/115-the-folded-tools-show-that-handwriting-to-text-is-on.md), [note-kit.md](wiki/note-kit.md).

## [2026-12-26] done | Brief 116: the black ink can be seen in the dark theme

The five inks of the note tools have a thin edge in the `outline` colour, on a phone and on a wide screen. In the dark theme
the edge of the black ink has a contrast of 3.8 to 1 against the ink and 4.0 to 1 against the panel, where it had 1.1 and
1.0. The built page is the drawing, pixel for pixel. The owner deploys the web app.
[The brief](briefs/done/116-the-black-ink-has-an-edge-in-the-dark.md).

## [2026-12-27] done | Brief 117: the note header has two rows on a small phone too

Below 380 px Save stands beside Undo, without its check mark, so the note tools end at 180 px and not at 228, and the page
doesn't jump when a note is saved. The words of a failed save take a short line under Save (200 px). From 380 px up nothing
changed. The built page is the drawing. The model `verify-notes` was run and synced, saving wasn't touched. The owner
deploys the web app. [The brief](briefs/done/117-the-note-header-has-two-rows-at-360-px.md).

## [2026-12-27] done | Brief 118: the Reset zoom button of a note can be pressed on a phone

The button lay under the bar at the bottom of the screen up to 820 px, and the bar took the press. It stands clear of the
bar now, or above the music player, and is 44 px high on a phone. From 821 px up it is where it was. The built page is the
drawing, pixel for pixel. The owner deploys the web app.
[The brief](briefs/done/118-reset-zoom-stands-above-the-bottom-bar.md), [note-kit.md](wiki/note-kit.md).

## [2026-12-27] todo | Brief 120 filed: the open todos become briefs

The owner had the Backlog's open todos read on 2026-12-27 and asked for every item to be built, with two rules: stored
data stays as it is, and a person sees no difference without an approved drawing. Each item was checked again in the
code before it became a brief. Nothing was built.

- [Brief 120](briefs/done/120-a-list-handed-over-never-replaces-a-page-just-sent.md), A list that is being handed over
  never replaces a page that was just sent: Home reads its list at the moment it writes the places, so a page that was
  sent meanwhile stays.

## [2026-12-28] done | Brief 120: a list that is being taken in never replaces a page that was just sent

Home writes the places of a list that has come after the details of the downloaded copies. A page that was sent in
between counted as sent by then, and the list's older place went over it, so without a network the book could open there.
The places go by the kept list now, as it is when they are written, and a book whose row an answer has replaced since is
left out. The model `verify-reading-place` takes a list in two steps, has two configs more that break the first rule, and
showed that the kept list alone was half a fix. Three new cases in `progress.replay.spec.ts`. Stored places are as they
were. [The brief](briefs/done/120-a-list-handed-over-never-replaces-a-page-just-sent.md), [pwa.md](wiki/pwa.md).

## [2026-12-31] maintenance | mise.toml beside .nvmrc

`mise.toml` names Node 26.15.0 beside `.nvmrc`, because mise doesn't read that file by itself. `mise install` and
`nvm install` now give the same Node, and a change of the version changes both files.
