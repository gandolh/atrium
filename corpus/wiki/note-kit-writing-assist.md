---
summary: The note kit's "Handwriting to text" reader (apps/web/src/note-kit/writing-assist/, built 2026-12-04 by brief 36) — when it reads and what it writes, the worker's pipeline (lines, rendering, tensor, decoding), loading and failure, the service worker cache, the vendored PP-OCRv5 Latin model, the measured memory over budget, and its tests. Read before touching handwriting recognition in the note kit.
updated: 2026-12-04
---

# Handwriting to text in the note kit

The kit's interface for it (`writingAssist`, `setWritingAssist`, `assistStatus`, `setAssistStatus`) is in
[note-kit.md](note-kit.md); why this model and what was rejected is in
[research-writing-assist.md](research-writing-assist.md). The build is
[brief 36](../briefs/done/36-handwriting-turns-into-text-when-its-toolbar-switch-is-on.md).

A Base UI `Toggle` after the Tool group (`HandwritingIcon`, "Handwriting to text", pressed like a checked tool) turns it
on. The host keeps it per browser: `NoteEditor.tsx` stores `"on"` or `"off"` under `atrium.note-writing-assist` (off
when missing, every read and write in a `try`/`catch`). The kit holds no storage key.

`writing-assist/use-handwriting-reader.ts` is the sheet's hook. While the switch is on, the group is the pen, fountain
pen and pencil strokes made on the current page since the switch went on or since the last read. 1500 ms after the
last pointer up it splits the group into lines and posts their points to the worker; a pointer down cancels the timer,
and a page flip, a tool change, switching off or unmounting forgets the group. The group empties when a read starts,
so ink a read left in place is not read again. A read that fires while the model loads waits for it. A line whose
reading has confidence 0.85 or more and some text loses its strokes and gains a `TextBox` at its top-left (`size`
0.03, `w` the line's width plus 0.05, at least 0.2, at most `1 - x`); every line of one read is one undo step. A line
converts only while all its strokes are still on the current page by object identity, so an erase or an undo drops
it. Any other line keeps its ink, and the status says "Couldn't read that clearly; the ink stays." for 4 s.

- **Loading.** The worker starts on the press that turns the switch on, or on the first stroke when the stored state is
  on; never when the editor opens. The status reads "Getting the handwriting reader (23 MB)…" until the model is
  ready. If the worker or the model fails, the switch goes off and the status says the reader didn't load. Switching
  off or unmounting the sheet terminates the worker.
- **The worker** (`reader.worker.ts`, a module worker). It runs `onnxruntime-web` 1.31.1 through its `/wasm` entry, one
  thread, with the WebAssembly file passed through `env.wasm.wasmPaths` (a `?url` import; the entry's default build
  carries the loader inside the worker chunk, so it fetches no `.mjs`). Each line is drawn on an `OffscreenCanvas` as
  centre-lines, 6 px wide with round caps, scaled so the median stroke box (boxes under a quarter of the band left out)
  is 40 px, with a margin of 6 px plus 5% of the band (`lines.ts`, `lineLayout`). The grey image is resized bilinearly
  to the model's 48 px rows and padded to at least 320 (`tensor.ts`), and the `[1, T, 838]` output is decoded greedily,
  with ş ţ turned into ș ț (`decode.ts`). A line more than 80 times as wide as it is tall is not read. Each read is a
  `performance.measure` named `handwriting-line` in the worker; no console output.
- **Lines** (`lines.ts`, `splitLines`). Each stroke's y span; overlapping spans merge into bands; a band under half
  the median band height joins the nearest band. The median counts each band once per stroke in it, so a few
  separate dots and marks cannot pull it down to a mark's height.
- **The model** (`latin-rec.onnx`, `latin-rec-dict.json`, `LICENSE`, `SOURCE.md`): PP-OCRv5 Latin mobile, vendored at
  a pinned revision with its hash; the dictionary keeps its duplicate entries in order.
- **Caching.** The `.onnx` and `.wasm` stay out of the precache. A `CacheFirst` runtime rule (`note-writing-assist`,
  4 entries) in `vite.config.ts` keeps them after the first press, so a reload reads offline. The worker chunk (85 kB)
  is precached with the app's JavaScript. Vite builds workers as ES modules (`worker.format: "es"`), and the dev
  server leaves `onnxruntime-web` out of its pre-bundling.
- **Memory.** In desktop Chrome on the production build, the page's renderer grew 199 MB when the model loaded and
  229 MB after three reads, over brief 36's 200 MB. After switching off it stayed about 140 MB up for 4 s and came back
  at about 5 s (9 MB over the start in one run, still 141 MB in another). Turning ORT's CPU memory arena and memory
  pattern off didn't lower it (216 MB at load), so the worker keeps ORT's defaults.
- **Tests.** `lines.test.ts`, `tensor.test.ts` and `decode.test.ts` beside the modules;
  [`e2e/writing-assist.spec.ts`](../../apps/web/e2e/writing-assist.spec.ts) on the dev app with the UJI test ink in
  `e2e/writing-assist-ink.json` (made by `e2e/make-writing-assist-ink.mjs` from a UJI Pen Characters v2 download).
