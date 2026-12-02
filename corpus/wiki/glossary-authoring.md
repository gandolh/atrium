---
summary: Naming authority for authored content — Notes (note, page, stroke, text box, note kit) and LaTeX (project, draft, published document, version, typesetting engine, supported subset, diagnostic); the collected-media half lives in glossary.md.
updated: 2026-12-02
---

# Glossary — authored content

The second half of the project's naming authority, split from
[glossary.md](glossary.md) when it outgrew the page-size rule. The split follows
D36's own distinction: **collected** things (library, media, reading state) are
defined there; **authored** things — what you make inside Atrium — are defined
here. Same rules: one canonical term per concept, `_Avoid_` lists the synonyms it
displaces, definitions only.

## Notes

**Note**:
One per-user notebook: an ordered list of note pages, stored server-side
(2026-07-20).
_Avoid_: notebook, document, doc, sketch

**Note page**:
A single page inside a note, carrying a template (blank / ruled / grid), a page
orientation, its strokes and its text boxes.
_Avoid_: canvas, sheet, slide, board

**Page orientation**:
Whether a note page is portrait (taller than wide) or landscape (wider than
tall), set per page; portrait is the default (2026-12-02). See `wiki/note-kit.md`.
_Avoid_: layout, rotation

**Stroke**:
One vector ink mark — sampled points with pressure, rendered via
perfect-freehand. Coordinates are normalized to page width.
_Avoid_: path, line, scribble, mark

**Nib**:
The stored kind of an ink stroke — `pen`, `fountain-pen`, `pencil` or
`highlighter` — and the perfect-freehand parameters that draw it. The parameter
table lives in `packages/shared` because the editor and the PDF export both set
the same ink (D44, D45).
_Avoid_: brush, pen type, tool (the editor's *tool* also covers eraser + text,
which are modes, not stored stroke kinds)

**Note folder**:
A per-profile container nesting notes and other folders. Root is `parent_id IS
NULL`; deleting one deletes every folder and note inside it (the web app asks first when a note is
inside, and counts what goes).
_Avoid_: notebook (that is a **note**), collection, tag, category

**Text box**:
A movable typed-text element placed on a note page.
_Avoid_: label, annotation, caption, textarea

**Note kit**:
The folder `apps/web/src/note-kit/` holding the note editor's writing half (the sheet, the toolbar, tool state,
undo and page rendering), used only through its `index.ts` (2026-12-02). See `wiki/note-kit.md`.
_Avoid_: ink library, canvas module

## Authoring

**LaTeX project**:
A per-profile document tree (`.tex`, `.bib`, figures) edited at `/latex` and
compiled server-side. Outside the media grid — authored, not collected (D36).
_Avoid_: paper, tex file, document, notebook

**Draft**:
The live, editable state of a LaTeX project — reachable only from the editor and
**never** shown in the gallery. Deleting it leaves published documents untouched.
_Avoid_: working copy, unpublished, source

**Published document**:
The single library entry a LaTeX project produces. One entry per project however
often publish is pressed — repeat publishes add versions, never cards. The UI calls the
act "Save to gallery" (the code keeps `publish`); the editor's Export menu holds that item beside the two downloads.
_Avoid_: export, output, final, artifact

**Version**:
One publish: its compiled PDF plus a zip of the whole project at that moment, so
it can be rebuilt. Selectable in the reader; the newest opens by default.
_Avoid_: revision, snapshot, release, build

## The engine

**Typesetting engine**:
Atrium's own TypeScript library (`packages/typeset`, the engine foundation of 2026-08-26, D38) that turns a
LaTeX project into a PDF. Ours, not TeX — it takes an in-memory file map and
returns bytes, with no filesystem, network, or shell. See `wiki/typeset.md`.
_Avoid_: the compiler, LaTeX, TeX, Tectonic, the renderer

**Supported subset**:
The exact set of LaTeX commands and environments the engine implements. The
scope line is **syntax, not semantics**: Atrium reads LaTeX-shaped documents, it
does not execute TeX. Anything outside it is a **diagnostic**, never a silent
skip.
_Avoid_: supported features, our LaTeX, the dialect, partial support

**Diagnostic**:
One structured problem from a compile — file, line, severity, message. Both a
real LaTeX error and "this engine does not implement `\foo`" are diagnostics;
the loud-failure contract (D38) means the second kind must always be produced.
_Avoid_: error, warning, log line, compile message
