import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import type { StrokePoint } from "@ebook-reader/shared";

import { decodeCtc, type LineReading } from "./decode";
import dictionary from "./latin-rec-dict.json";
import { lineLayout, STROKE_WIDTH_PX, type LineLayout } from "./lines";
import modelUrl from "./latin-rec.onnx?url";
import { lineTensor, TENSOR_HEIGHT } from "./tensor";
import type { ReaderReply, ReaderRequest } from "./protocol";

const MAX_LINE_RATIO = 80;
const LINE_MEASURE = "handwriting-line";

ort.env.logLevel = "error";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: wasmUrl };

function reply(message: ReaderReply): void {
  self.postMessage(message);
}

async function openSession(): Promise<ort.InferenceSession> {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`model: HTTP ${response.status}`);
  const model = new Uint8Array(await response.arrayBuffer());
  return ort.InferenceSession.create(model, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
    logSeverityLevel: 3,
  });
}

function drawLine(line: readonly (readonly StrokePoint[])[], layout: LineLayout): Uint8Array {
  const canvas = new OffscreenCanvas(layout.width, layout.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d context");
  context.lineWidth = STROKE_WIDTH_PX;
  context.lineCap = "round";
  context.lineJoin = "round";
  const place = ([x, y]: StrokePoint): [number, number] => [
    (x - layout.box.minX) * layout.scale + layout.margin,
    (y - layout.box.minY) * layout.scale + layout.margin,
  ];
  for (const points of line) {
    const [first, ...rest] = points.map(place);
    if (!first) continue;
    context.beginPath();
    context.moveTo(...first);
    if (rest.length) for (const point of rest) context.lineTo(...point);
    else context.lineTo(first[0] + 0.01, first[1]);
    context.stroke();
  }
  const { data } = context.getImageData(0, 0, layout.width, layout.height);
  const grey = new Uint8Array(layout.width * layout.height);
  for (let i = 0; i < grey.length; i++) grey[i] = 255 - (data[i * 4 + 3] ?? 0);
  return grey;
}

async function readLine(
  session: ort.InferenceSession,
  line: readonly (readonly StrokePoint[])[],
): Promise<LineReading> {
  const start = performance.now();
  const layout = lineLayout(line.map((points) => ({ points })));
  if (layout.width / layout.height > MAX_LINE_RATIO) return { text: "", confidence: 0 };
  const { data, width } = lineTensor(drawLine(line, layout), layout.width, layout.height);
  const input = new ort.Tensor("float32", data, [1, 3, TENSOR_HEIGHT, width]);
  const outputs = await session.run({ [session.inputNames[0] ?? "x"]: input });
  const output = outputs[session.outputNames[0] ?? ""];
  if (!output) throw new Error("no output");
  const [, frames = 0, classes = 0] = output.dims;
  if (classes !== dictionary.length + 2) throw new Error(`the model gives ${classes} classes`);
  const reading = decodeCtc(output.data as Float32Array, frames, classes, dictionary);
  input.dispose();
  output.dispose();
  performance.measure(LINE_MEASURE, { start, end: performance.now() });
  return reading;
}

const session = openSession();
session.then(
  () => reply({ kind: "ready" }),
  () => reply({ kind: "failed" }),
);

self.addEventListener("message", (event: MessageEvent<ReaderRequest>) => {
  const request = event.data;
  void session.then(
    async (opened) => {
      const readings: LineReading[] = [];
      for (const line of request.lines) {
        try {
          readings.push(await readLine(opened, line));
        } catch {
          readings.push({ text: "", confidence: 0 });
        }
      }
      reply({ kind: "read", id: request.id, readings });
    },
    () => undefined,
  );
});
