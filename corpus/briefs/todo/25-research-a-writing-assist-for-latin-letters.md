# Brief 25: Research: which writing assist for Latin letters the note editor should get, and how it runs on the device

**Depends on:** 21 (the build brief this files lands in the note kit).

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Research a text writting assist for latin letters which should be enabled by a
button."

The note editor draws freehand strokes (four nibs on `perfect-freehand`, already smoothed by its `streamline` and
`smoothing` options) and holds typed text boxes, on pages stored as JSON (`notePageSchema` in
[notes.ts](../../../packages/shared/src/notes.ts)). After brief 21 the writing code lives in `apps/web/src/note-kit/`.
The owner writes Romanian and English; Android is the main phone, a desktop browser the other screen. The box gets no
extra storage and app memory should go down, not up, so the assist must run in the browser.

## What to find out

1. **What the owner most likely means.** Weigh at least these readings against what the editor draws and the owner's
   words, and pick one, with the reason:
   - handwriting to text: recognise handwritten Latin-script words (Romanian diacritics included) and turn them into a
     text box, as GoodNotes, Samsung Notes and OneNote's "Ink to text" do;
   - letter-shape assist: tidy handwriting while you write (straighter baselines, cleaner letter shapes, as iPadOS's
     Scribble refinement does), beyond the smoothing the nibs already apply;
   - typing help in text boxes: Romanian diacritics (ă â î ș ț) for keyboards that lack them.
   If two readings stay equally likely after the evidence, pick the one that fits the editor best and mark it
   "Controller's call (owner may overrule)" in the page and the build brief.
2. **On-device options for the chosen reading**, each with: does it run in Chrome on Android and on desktop, Romanian
   support, download size and when it loads, memory while running, latency on a mid-range phone, licence, upkeep.
   Candidates to check at least: the browser Handwriting Recognition API (`navigator.createHandwritingRecognizer`:
   where it actually ships), Google ML Kit Digital Ink (native only, so say what a web app can and cannot use), TrOCR
   and other handwriting models through `transformers.js` or ONNX Runtime Web, small online-ink recognisers ($P or
   $Q point-cloud recognisers with letter templates), Tesseract.js (for completeness: it reads print), and for shape
   assist the stroke-fitting methods (Ramer-Douglas-Peucker, Chaikin, baseline fitting). Paid and server-side services
   (MyScript, cloud OCR) are out: name them once and why.
3. **How the button behaves**: a toggle in the toolbar, its state kept per browser, what happens to strokes written
   while it is on (converted on a pause, on a gesture, or on demand), and how it is undone.

Search terms: "handwriting recognition API chrome android", "createHandwritingRecognizer support", "transformers.js
trocr handwritten", "online handwriting recognition javascript", "ink to text web", "scribble handwriting refinement".

## Decisions

All settled. None of them is open.

- **Output page**: `corpus/wiki/research-writing-assist.md`, under the corpus page-size limit, with `summary:` and
  `updated:` frontmatter: the reading chosen and why, the options table, the recommendation, and what was rejected.
- **The recommendation must fit**: on-device only, no paid API, no new server process or memory, lazy-loaded on the
  first press of the button so the editor's first load does not grow, and working in Chrome on Android.
- **The brief ends by filing the build brief** in `corpus/briefs/todo/` (the next free number, with no open question
  left), its board ticket (`brief-board create`), and a log entry. If no option fits, the page says so and the
  follow-up is not filed; the outcome then tells the owner what would have to change.
- **No code changes** in this brief.

## Files you OWN

- `corpus/wiki/research-writing-assist.md`, the build brief it files, `corpus/log.md`, this brief's outcome

## Files you must NOT touch

- Anything outside `corpus/`.

## Steps

1. Read the note kit and `notes.ts` to list what the editor draws and stores.
2. Research the readings and the options; try the browser API's feature detection in a desktop Chrome and in Android
   emulation if it can be done without installing anything.
3. Write the page, then the build brief and its ticket.

## Acceptance

- [ ] The page names the chosen reading with its evidence, and every option with the measures in point 2.
- [ ] The build brief (or the reason none is filed) has no open question and states its download and memory budget.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- None: research only.

## Owner decisions

- Asked 2026-12-02 (owner): research a writing assist for Latin letters, switched on by a button. Which reading to build
  and which option to use are left to this research, as the controller's calls.
