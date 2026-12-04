---
summary: Research for brief 25 (2026-12-04) on the note editor's writing assist for Latin letters. Reading picked (handwriting to text, the controller's call, which the owner confirmed on 2026-12-04). Every on-device option with Chrome-on-Android support, Romanian, download, memory, latency and licence; accuracy measured on real handwriting and real pen ink. The pick is PaddleOCR's PP-OCRv5 Latin line recognizer (8 MB, Apache-2.0) in a worker behind a toolbar switch, with a confidence gate. Also what was rejected and what would change the call. Read before touching handwriting recognition in the note kit.
updated: 2026-12-04
---

# A writing assist for Latin letters

The owner asked on 2026-12-02: "Research a text writting assist for latin letters which should be enabled by a button."
This page answers [brief 25](../briefs/done/25-research-a-writing-assist-for-latin-letters.md). The build is
[brief 36](../briefs/done/36-handwriting-turns-into-text-when-its-toolbar-switch-is-on.md). Sources were read on
2026-12-04, and the measurements were taken that day.

## The answer

- **Reading: handwriting to text.** Written lines turn into text boxes. **Controller's call; the owner confirmed it on 2026-12-04.**
- **Engine: PP-OCRv5 Latin mobile recognizer** (PaddlePaddle, Apache-2.0), an 8.0 MB ONNX line model whose alphabet
  has ă â î ș ț. It runs on `onnxruntime-web` (MIT, WebAssembly, one thread) in a worker. It loads on the switch's first
  press and costs the server nothing.
- **What to expect:** print-style English reads well. On the lines it is sure of, about 3 characters in 100 come out
  wrong. Romanian reads worse: about 10 in 100 on the lines it is sure of, and it drops more than half the diacritics.
  On scanned joined-up writing, half the English lines pass the confidence gate, at about 7 wrong characters in 100;
  the rest stay ink. No on-device option reads Romanian handwriting well today. This one is the best of what runs in
  Chrome on Android.

## Which reading

| Reading | For it | Against it |
|---|---|---|
| **Handwriting to text** | "text" is the output; "Latin letters" names a *script*, which matters to a recognizer (each is trained per script) and to nothing else here; "enabled by a button" is how Samsung Notes and OneNote switch ink-to-text on; the page already stores both ink and text boxes, so a conversion needs no schema change | the editor smooths ink already, and a recognizer is the heaviest of the three |
| Letter-shape assist | iPadOS 18's Smart Script tidies handwriting "smoothing and straightening handwritten text in real time" | the request says "text"; shape tidying is script-free, so "Latin letters" would add nothing; Smart Script has no web equivalent |
| Typing help for diacritics | the owner writes Romanian | a Romanian keyboard layout types ă â î ș ț on both screens already; the owner would have said "Romanian", and a keyboard aid needs no switch |

The words lean towards handwriting to text, but they do not rule out letter-shape assist. So this was the controller's
call, and the owner confirmed it on 2026-12-04.

## What the editor hands a recognizer

From `notes.ts` and `note-kit/` at `c7120bd`: a page holds `strokes` (each a tool, a colour, a size and points
`[x, y, pressure]` normalised to the page width, in drawing order, with no timestamps) and `texts` (`TextBox`: `x`, `y`,
`w`, `text`, `size`). The sheet captures pointer events with their coalesced points. The Text tool makes boxes with
`size: 0.03` and `w: 0.4`, and the PDF and PNG exports already draw text boxes. Turning strokes into a text box is
therefore an ordinary page change (`beginChange` plus `mutatePage`): one undo step, and nothing changes in the API or
the schema. Because the stored ink has no timing, recognizers that need it (ML Kit, the browser API) could only use
live pointer events. The pick reads an image of the line, so it can read any stored stroke.

## The options

| Option | Chrome on Android | Desktop | Romanian | Download, when | Memory | Latency | Licence, upkeep | Verdict |
|---|---|---|---|---|---|---|---|---|
| Handwriting Recognition API (`navigator.createHandwritingRecognizer`) | **no**: chromestatus lists no Android milestone; "only implemented / available on certain Chrome OS devices" | ChromeOS only. Headless Chrome 150 on Linux exposes neither method; Android emulation can't change what a desktop binary exposes, so Android was judged from chromestatus | the OS's | none | the OS's | the OS's | WICG draft; entry last updated 2022-08-16 | rejected: not on the owner's screens |
| ML Kit Digital Ink | native SDK only; a web page cannot call it | no | `ro-RO` | about 20 MB per language, on demand | n/a | n/a | free, closed | rejected: needs a native wrapper |
| Prompt API (Gemini Nano, image input) | **no**: "Prompt API on Android" is Proposed | Chrome 148 | general model | a model the browser downloads for every site | n/a | n/a | closed | rejected |
| TrOCR-small handwritten (`transformers.js`) | yes (WASM) | yes | **no**: fine-tuned on English (IAM); 0 of 300 diacritics read | 63.2 MB int8 ONNX + 4.5 MB tokenizer + 14.8 MB WASM | +185 MB (native) | 612 ms a line (native, one thread) | MIT | rejected: best English, no Romanian, 3.6× the download |
| **PP-OCRv5 Latin mobile rec** | **yes** | yes | alphabet has ă â î ș ț and capitals; on real ink it read ă 82 of 132 times, â 8 of 48, ș 10 of 36, ț and Î never | **8.0 MB ONNX + 14.8 MB WASM**, on the first press | **+146 MB** (V8 WASM) | **91 ms** a line (V8 WASM, one thread) | Apache-2.0; two pinned static files | **chosen** |
| PP-OCRv5 mobile rec (Chinese, English, Japanese) | yes | yes | alphabet lacks î, Ă, Â, Î and Ț; on real ink it read only ă | 16.5 MB + WASM | +113 MB (native) | 50 ms (native) | Apache-2.0 | rejected: can't write î, twice the size, Romanian fonts 9.3% against 1.6%, and less clean past the gate (8.0% against 5.6% CER at 0.85) |
| SimpleHTR (Xournal++ HTR) | yes | yes | ASCII only, single words | 13 MB | n/a | n/a | MIT | rejected |
| gigapdf handwriting CRNN | yes | yes | not in its list | 13 MB | n/a | n/a | PolyForm Noncommercial | rejected: licence, no Romanian |
| DE-HTR v2 | yes | yes | German only | 10.4 MB | n/a | n/a | Apache-2.0 | a reference: 8% CER once trained on its own language |
| $P / $Q point-cloud recognizers | yes | yes | only with our own letter templates | a few kB | a few kB | ms | New BSD | rejected: one gesture against templates; no letter splitting, no words |
| Tesseract.js | yes | yes | `ron` data | 2.9 MB WASM + 1.7 MB `ron` + 3.0 MB `eng` (gzip) | n/a | n/a | Apache-2.0 | rejected: Tesseract "is designed for printed text" |
| Stroke fitting (Ramer-Douglas-Peucker, Chaikin, baseline fit) | yes | yes | n/a | 0 | 0 | ms | own code | shape reading only: RDP makes ink angular, Chaikin repeats `perfect-freehand`'s smoothing, a baseline fit levels a word but not its letters |
| A keyboard's handwriting layout | writes into a focused text box, not on the page | n/a | n/a | n/a | n/a | n/a | n/a | not an editor button; the web's own hooks for stylus writing are not coming: `touch-action: handwriting` is Proposed, the `handwriting` attribute has no active development |

Out from the start: MyScript iink (a paid licence) and cloud OCR (Google Cloud Vision, Azure Read). Both cost money,
and both send the page off the device to a server.

## The bench

Accuracy comes from native `onnxruntime` 1.23.2 on a laptop CPU (Ryzen 7 7735U), one thread. Browser figures come from
`onnxruntime-web` 1.31.1 running WASM in V8 (Node 24), also one thread. It gave the same text as native on 36 of 36
lines. CER is character error rate: edits divided by reference characters.

- **IAM**: 30 test lines, English, scanned pen on paper (the `Teklia/IAM-line` mirror); spaces ignored, since IAM spaces
  out its punctuation.
- **RIMES**: 30 French test lines with accents (`Teklia/RIMES-2011-line`), to check accents in real handwriting.
- **Real ink**: UJI Pen Characters v2 (online pen samples from 60 writers, CC BY 4.0). 12 writers × 6 Romanian + 6
  English sentences, built letter by letter from each writer's samples. Breves, circumflexes and commas were added as
  strokes, and the result was drawn as centre-lines like the editor's ink. This is the nearest stand-in for print-style
  writing in the editor.
- **Fonts**: Caveat, Kalam and Patrick Hand (OFL), 6 Romanian + 6 English lines each.

| Model | IAM, EN | Ink, EN | Ink, RO (diacritics read) | RIMES, FR (accents read) | Fonts RO / EN |
|---|---|---|---|---|---|
| PP-OCRv5 Latin | 22.8% | 9.8% | 16.4% (100 of 300) | 29.8% (8 of 58) | 1.6% / 0.0% |
| PP-OCRv5 main | 19.9% | 7.8% | 16.0% (99 of 300, all of them ă) | 29.2% (10 of 58) | 9.3% / 0.0% |
| TrOCR-small | 6.2% | 6.3% | 39.5% (0 of 300) | 35.4% (0 of 58) | 27.1% / 3.5% (looser crop) |

- **Preprocessing decides a lot.** A crop margin of 5% of the line height against 20% moved Romanian ink from 16.4% to
  24.0%, and the font lines from 1.6% to 16.8%. A stroke 15% of the x-height read best (8%: 17.2%, 25%: 19.2%).
  Binarising the IAM scans made the Latin model worse, so scan noise doesn't explain the IAM figure.
- **The editor can't know the x-height.** The table scales each line by its writer's x-height. The build scales by the
  median height of the line's stroke boxes instead (40 px), with fixed letter gaps. Re-run that way, ink reads worse
  overall (Romanian 20.6%, English 16.0%) but the same past the gate: English 46 of 72 lines at 2.9%, Romanian 34 of 72
  at 10.0% with 61 of 141 diacritics. Scaling by the band's height did no better (96 px: 20.8% and 17.1%).
- **The confidence gate works, with one blind spot.** Confidence is the mean top probability over the frames that
  aren't CTC blanks. On the 144 ink lines, good lines (CER 10% or less) had a median of 0.95 and bad ones (over 25%)
  0.61. Those two groups separate almost perfectly (AUC 0.999), but lines in between overlap. At **0.85**, English
  converts 56 of 72 lines at 3.2% CER, and Romanian 40 of 72 at 9.3%, keeping 76 of 163 diacritics. On the scans, 14 of
  30 IAM lines pass at 6.9%, and 6 of 30 RIMES lines at 12.1%. The blind spot: a Romanian line read without its
  diacritics can pass the gate, since the model is sure of "a" where it should write "ă". With the build's scaling,
  9 of 144 lines passed with CER over 15%. Scribbles stay ink: a spiral scored 0.28, loops 0.82.
- **Browser cost:** session 0.4 s, then 91 ms a line (median; 164 ms slowest), and the process grew by 146 MB. A
  mid-range phone core is about 2.5 to 4 times slower: **an estimate, not a measurement**, of 230 to 370 ms a line and
  1 to 1.6 s to start.
- **Production headers:** the CSP sets only `frame-ancestors` and `object-src`, so WebAssembly compiles. There is no
  COOP or COEP, so no `SharedArrayBuffer`, and ORT runs one thread. Pages are served gzip.

## Recommendation

Build handwriting to text on the PP-OCRv5 Latin recognizer, as [brief 36](../briefs/done/36-handwriting-turns-into-text-when-its-toolbar-switch-is-on.md) sets out:

- **The button**: a "Handwriting to text" switch in the toolbar, after the Tool group. It is kept per browser by the host
  (as the custom colour is) and off by default.
- **While it is on**: the pen nibs write ink as usual. After 1.5 s with no new stroke, the strokes written since the
  last conversion are split into lines and read in a worker. A line at 0.85 confidence or above becomes a text box at
  the line's top-left, in the Text tool's size. Below that the ink stays, and a status line says so.
- **Undo**: a conversion is one undo step, which brings the ink back.
- **Load**: the model loads on the press that turns the switch on, or on the first stroke when the stored state is on.
  It never loads when the editor opens. Switching off ends the worker and frees its memory.
- **Budget**: the editor's first load is unchanged. The first press downloads at most 23 MB uncompressed (8.0 MB model
  plus 14.8 MB WASM; about 11 MB if the WASM is gzipped), once, after which the service worker's runtime cache keeps it.
  Memory grows by at most 200 MB while the switch is on (146 MB measured). The box gains about 23 MB of static files
  and no process or memory.

## What would change the call

- **Chrome ships the Handwriting Recognition API on Android** (watch its chromestatus entry): use it first. It costs no
  download, and the OS recognizers read Romanian. Keep PP-OCR as the fallback.
- **Diacritics prove the main annoyance.** Train a small Romanian and English line model the way DE-HTR v2 was trained
  (about 10 MB; IAM, RIMES, synthetic Romanian lines and the owner's own samples; hours on one GPU), or add a word-list
  diacritics restorer. Neither was measured here.
- **The owner meant letter-shape assist.** A per-word baseline fit is small code. A Smart Script-style refiner has no
  web path.
- **The owner meant diacritics typing.** An ă â î ș ț strip shown while a text box has focus, with no model.

## Sources (all read 2026-12-04)

- chromestatus: Handwriting Recognition API (5263213807534080), Prompt API (5134603979063296), Prompt API on Android
  (5888755098583040), `touch-action: handwriting` (5131558514851840), via its JSON API.
- WICG explainer and spec: `github.com/WICG/handwriting-recognition`; blink-dev "Intent to Prototype" thread (ChromeOS
  first, other platforms need their own intents).
- ML Kit Digital Ink: `developers.google.com/ml-kit/vision/digital-ink-recognition` (Android and iOS; "Around 20MB of
  storage is required per language"; `ro-RO` in the base models list).
- Hugging Face model cards and file lists: `PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx` (revision `89d3a50`),
  `PaddlePaddle/PP-OCRv5_mobile_rec_onnx`, `Xenova/trocr-small-handwritten`, `microsoft/trocr-small-handwritten` (IAM,
  single text lines), `PellelNitram/xournalpp-htr-simple-htr`, `ronylicha/gigapdf-ocr-handwriting`,
  `naeyn/de-htr-web-v2`. PaddleOCR's PP-OCRv5 multilingual page lists Romanian for the Latin model.
- `microsoft/unilm` TrOCR README (sizes, IAM CER 4.22 for TrOCR-Small); npm registry and unpkg file lists for
  `onnxruntime-web` 1.31.1, `@huggingface/transformers` 4.3.2, `tesseract.js` 7.0.0, `tesseract.js-core` 6.1.2.
- $Q: `depts.washington.edu/acelab/proj/dollar/qdollar.html` (New BSD). Tesseract FAQ ("designed for printed text").
- Apple Newsroom, June 2024: iPadOS 18, Smart Script.
- Data: UJI Pen Characters v2 (UCI, CC BY 4.0), IAM and RIMES line mirrors on Hugging Face, Google Fonts (OFL).
