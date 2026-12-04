# Brief 36: With "Handwriting to text" switched on, written lines turn into text boxes

**Depends on:** 25 (the research that picked this), 21 (the note kit), 23 (the host keeps per-browser state for the kit).

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Research a text writting assist for latin letters which should be enabled by a button."
Brief 25 read that as handwriting to text. That reading is the **controller's call, and the owner may overrule it**.
The research and its measurements are in
[research-writing-assist.md](../../wiki/research-writing-assist.md): read its "The bench" and "Recommendation"
sections first. In short, no browser API reads handwriting in Chrome on Android. PaddleOCR's PP-OCRv5 Latin line
recognizer is an 8.0 MB ONNX model whose alphabet has ă â î ș ț, and on real pen ink it reads print-style English well
and Romanian less well. Its confidence tells good reads from bad ones.

The editor today (`apps/web/src/note-kit/`, see [note-kit.md](../../wiki/note-kit.md)): a page holds `strokes`
(points `[x, y, pressure]` normalised to the page width) and `texts` (`TextBox`: `id`, `x`, `y`, `w`, `text`, `size`).
The Text tool makes boxes with `size: 0.03`. `beginChange` plus `mutatePage` is one undo step. The PDF and PNG exports
already draw text boxes, so nothing in `@ebook-reader/shared` or the API changes.

## Decisions

All settled. None of them is open.

- **The model, vendored.** `PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx` on Hugging Face, revision
  `89d3a50e2c27e2e7cceeab0e944c25c807d5db4f`, file `inference.onnx`: 8,042,023 bytes, SHA-256
  `7888113072263cb471b93f66dd5e2ad70548dc526fa1ace760d0d973dd121498`. Commit it as
  `apps/web/src/note-kit/writing-assist/latin-rec.onnx`. Next to it go `latin-rec-dict.json` (the 836 entries of
  `PostProcess.character_dict` from the same revision's `inference.yml`, in order), the Apache-2.0 text as `LICENSE`,
  and `SOURCE.md` (the repo id, the revision and the hash; no URLs or paths). Rejected: fetching the model from Hugging
  Face at run time, because a third party would see every first use and could move or rate-limit the file; and a
  download at build time, because the deploy would then need the network.
- **The runtime.** `onnxruntime-web` pinned to `1.31.1` (MIT) in `apps/web`, through its `onnxruntime-web/wasm` entry
  (CPU only), with `env.wasm.numThreads = 1`. Production has no COOP or COEP, so there are no threads. Both runtime
  files (the `.wasm` and the loader `ORT` fetches) are emitted by Vite as hashed assets of the app and passed through
  `env.wasm.wasmPaths`. Nothing comes from a CDN. Rejected: WebGPU (its runtime is 29.5 MB, and phone support varies)
  and `transformers.js` (TrOCR can't read Romanian, and this model needs no tokenizer).
- **A module worker** at `writing-assist/reader.worker.ts`, created with `new Worker(new URL(...), { type: "module" })`
  the first time it is needed. It renders each line on an `OffscreenCanvas`, runs the model and returns
  `{ text, confidence }` per line. It is terminated when the switch goes off or the sheet unmounts.
- **Lines.** Take the group's strokes and project each stroke's `[minY, maxY]` onto the y axis. Merge overlapping spans
  into bands. A band less than half the median band's height (dots, breves, circumflexes, commas) joins the nearest
  band. Each band is one line.
- **Rendering a line** (the research's best numbers). Draw the strokes' centre-lines, not the nib's outline, in black
  with round caps and joins on white. Scale them so the median height of the line's stroke boxes is 40 px, ignoring
  boxes under a quarter of the band's height. Strokes are 6 px wide, with a margin of 6 px plus 5% of the rendered band
  height on every side.
- **The tensor** (as PaddleOCR prepares it). Take the line image's `w × h`. Set `ratio = max(320 / 48, w / h)`,
  `W = floor(48 × ratio)` and `rw = min(W, ceil(48 × w / h))`. Resize bilinear to `rw × 48`, put the grey value into
  all three channels, scale each as `(v / 255 − 0.5) / 0.5`, and pad with zeros to `W`. The input is `x`,
  `[1, 3, 48, W]`.
- **Decoding.** The output is `[1, T, 838]` probabilities. Class 0 is the CTC blank, classes 1 to 836 are the
  dictionary in order, and 837 is a space. Decode greedily: take the argmax per frame, collapse repeats and drop blanks.
  **Confidence** is the mean top probability over the frames whose argmax isn't blank. Normalise ş ţ Ş Ţ to ș ț Ș Ț,
  then trim.
- **When it reads.** While the switch is on, the group is the strokes made with the pen nibs (pen, fountain pen,
  pencil; not the highlighter) on the current page since the switch went on or since the last conversion. Reading
  starts 1500 ms after the last pointer up, and a pointer down cancels the timer. A page flip, a tool change, switching
  off or unmounting forgets the group, and its ink stays.
- **What it writes.** A line with confidence **0.85** or more and non-empty text loses its strokes and gains a
  `TextBox`: `{ id: crypto.randomUUID(), x: line minX, y: line minY, w: clamp(line width + 0.05, 0.2, 1 − x), text,
  size: 0.03 }`. All the lines converted from one group are one undo step (`beginChange` once). A line under 0.85
  keeps its ink, and the status shows "Couldn't read that clearly; the ink stays." for 4 s, as the orientation refusal
  does. A line converts only if every one of its strokes is still in the current page's `strokes` by object identity;
  otherwise its result is dropped (it was erased, or the page was undone).
- **The switch.** A Base UI `Toggle` (copy the app's `components/ui/Toggle.tsx` into the kit's `components/ui/`)
  directly after the Tool group. Its `aria-label` and `title` are "Handwriting to text". It has a new
  `HandwritingIcon` in `icons.tsx`, a pen stroke beside a serif T in the kit's icon style (24 px box, 1.75 stroke). Its
  pressed state matches a checked tool (`bg-paper-raised text-accent shadow-sm`), and it is `h-11 w-11 md:h-9 md:w-10`
  like the tools.
- **State and status.** `NoteKitOptions` gains `writingAssist?: boolean` and
  `onWritingAssistChange?: (on: boolean) => void`. `NoteKit` gains `writingAssist`, `setWritingAssist` and
  `assistStatus: string | null`, which the toolbar shows in its own `role="status"` span. Without the props, the kit
  keeps the state for the session. The host (`notes/NoteEditor.tsx`) keeps it in `localStorage` under
  `atrium.note-writing-assist` (`"on"` or `"off"`; off when missing), with every read and write in a `try`/`catch`.
  The kit holds no storage key.
- **Loading.** Load on the press that turns the switch on, or on the first stroke when the stored state is on; never
  when the editor opens. While it loads, the status reads "Getting the handwriting reader (23 MB)…". If it fails, the
  status reads "The handwriting reader didn't load. Check the connection and switch it on again." and the switch goes
  off.
- **Caching.** The `.onnx` and `.wasm` match none of the precache `globPatterns`, so they stay out of the precache. A
  `runtimeCaching` rule in `apps/web/vite.config.ts`, `CacheFirst`, cache name `note-writing-assist`, `maxEntries: 4`,
  matched on the two hashed file names, keeps them for offline use after the first press.
- **Budget.** The entry chunk doesn't grow (±1 kB). The editor's route chunk grows by 6 kB gzip at most. The first press
  downloads at most 23 MB uncompressed, once. While the switch is on, memory grows by 200 MB at most. A line takes
  200 ms or less (median) in desktop Chrome after the model has loaded. The box gains about 23 MB of static files and
  no process.
- **Test ink.** `apps/web/e2e/writing-assist-ink.json` holds 24 lines, the research's 12 sentences for UJI writers
  `trn_UJI_W06` and `tst_UPV_W18`. They are built from UJI Pen Characters v2 (CC BY 4.0; the attribution goes in the
  file's `source` field), and `apps/web/e2e/make-writing-assist-ink.mjs` builds them from a UJI download whose path it
  takes as an argument. The download itself is not committed. The rule, as the research measured it:
  - The sentences. Romanian: "Mâine am ședință la birou la ora nouă", "Cumpără pâine, lapte și brânză", "Întâlnire cu
    Ștefan despre buget", "Țara noastră are munți frumoși", "Să nu uit să plătesc factura", "Învățăm pentru examenul de
    joi". English: "Call the dentist on Monday morning", "Buy milk, bread and two apples", "Review the draft before
    Friday", "The quick brown fox jumps over the lazy dog", "Meeting notes: budget, hiring, travel", "Remember to water
    the plants".
  - Letters. Each letter is the writer's `-01` sample, keeping its y as written. The next letter's left edge goes
    0.15 × `aw` after the previous right edge, and a space adds 0.6 × `aw` more. `aw` is the median width of the
    writer's a, e, n, o and s; `xh` is the median height of their x and o.
  - Marks, added as strokes, with the letter's box `(x0, y0, x1, y1)`, `cx` its centre and `w = max(x1 − x0, 0.5 × xh)`.
    Breve (ă, Ă): 9 points on `x = cx + t × 0.25w`, `y = y0 − 0.38xh + (1 − t²) × 0.2xh` for `t` from −1 to 1.
    Circumflex (â, Â, î, Î): `(cx − 0.25w, y0 − 0.1xh)`, `(cx, y0 − 0.38xh)`, `(cx + 0.25w, y0 − 0.1xh)`. Comma below
    (ș, Ș, ț, Ț): `(cx, y1 + 0.12xh)`, `(cx − 0.02w, y1 + 0.25xh)`, `(cx − 0.12w, y1 + 0.38xh)`. For î, the i's
    highest stroke (by mean y) is its dot: drop it when the i has more than one stroke, before the circumflex goes on.
  - Each line is scaled to fit the page: it runs from x 0.05 to x 0.95, with its top at y 0.1, in page-width units.
    The x-height then comes out between 0.017 and 0.031 of the page width. At a fixed 0.03 the lines would be 0.88 to
    1.54 page widths long.
- **Lines the research read exactly**, at 0.85 or above, through the Python pipeline with the points fitted as above
  and rounded to whole pixels of a 768 px sheet (1280x800) and a 358 px one (390x844): `trn_UJI_W06` English 1 to 6,
  and `tst_UPV_W18` English 2 and 6. The exact-read check uses `tst_UPV_W18` English 6, "Remember to water the plants"
  (0.972 at 768 px, 0.988 at 358 px). If the browser pipeline reads it differently, use the first line of this list
  that it reads exactly at both widths, and note the difference in the outcome. `tst_UPV_W18` Romanian 5 was exact at
  full resolution, but at whole pixels it read "uit" as "ut".
- **The scribble** for the "ink stays" check is one stroke: a spiral of about five turns, 0.15 of the page wide. The
  research's spiral scored 0.28.

## Files you OWN

- `apps/web/src/note-kit/writing-assist/` (new): the worker, its hook, the line, tensor and decoding modules with their
  `*.test.ts`, the model, its dictionary, `LICENSE`, `SOURCE.md`
- `apps/web/src/note-kit/`: `use-note-kit.ts`, `NoteSheet.tsx`, `NoteToolbar.tsx`, `icons.tsx`, `index.ts`,
  `components/ui/Toggle.tsx`
- `apps/web/src/notes/NoteEditor.tsx`, `apps/web/vite.config.ts`, `apps/web/package.json`, `package-lock.json`,
  `knip.config.js` (only if knip flags the worker)
- `apps/web/e2e/writing-assist.spec.ts`, `apps/web/e2e/writing-assist-ink.json`,
  `apps/web/e2e/make-writing-assist-ink.mjs`
- `corpus/`: the outcome, `log.md`, `wiki/note-kit.md`, `wiki/research-writing-assist.md` (point its brief 36 links at
  `done/`), the Notes line in `wiki/status.md`

## Files you must NOT touch

- `@ebook-reader/shared`, the API, the PDF export, the other tools' behaviour, `vendor/`.

## Steps

1. Before shots of the toolbar at 1280x800 light and 390x844 dark into `corpus/verify/<date>-writing-assist/`.
2. The vendored model files and the dependency; the line, tensor and decoding modules and their unit tests; the worker.
3. The kit state, the sheet's timer and group, the switch, the status and the host's storage.
4. The service worker rule; measure the budget.
5. The test ink and the Playwright walk.
6. After shots: switch off, on, the loading status, a converted line, the "ink stays" status, at both sizes; check light,
   sepia and dark.

## Acceptance

- [ ] Unit tests: two written lines with i-dots, a breve and a ș comma split into exactly two lines; decoding collapses
      repeats, drops blanks, gives the confidence and turns ş into ș; the tensor has the shape and edge values above.
- [ ] Playwright on the dev app (1280x800, and 390x844 with touch emulation): with the switch on, the exact-read line
      above, drawn with the pointer, becomes a text box with that text after 1.5 s. One Undo brings the ink back and
      removes the box. The spiral stays ink and shows "Couldn't read that clearly; the ink stays."
- [ ] The switch is off in a fresh browser, and its state survives a reload.
- [ ] Opening the editor, with the switch off or on, fetches neither the model nor the WASM. The first press fetches
      each once. After a reload, a conversion fetches neither from the network. The entry chunk stays within ±1 kB,
      and the editor chunk grows by 6 kB gzip at most.
- [ ] The Chromium renderer's RSS (`ps`) grows by 200 MB at most after three conversions, and drops back within 5 s of
      switching off.
- [ ] The worker's logged median time per line is 200 ms or less in desktop Chrome.
- [ ] The outcome records, for all 24 fixture lines through the browser pipeline, the CER, how many lines converted at
      0.85, and how many diacritics survived, beside the research's figures.
- [ ] The switch has a 44 px target on a phone, the status fits at 360 px without sideways scrolling, and light, sepia
      and dark are checked.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout (static web client only).
- Then, on the phone: switch "Handwriting to text" on, write three Romanian and three English lines in print, and say
  whether the text boxes read right. The answer decides whether the diacritics follow-up in the research page's "What
  would change the call" is worth a brief.

## Owner decisions

- Asked 2026-12-02 (owner): a writing assist for Latin letters, switched on by a button. The reading (handwriting to
  text), the model, the 1.5 s pause, the 0.85 gate and the switch's place are the controller's calls; the owner may
  overrule the reading.
