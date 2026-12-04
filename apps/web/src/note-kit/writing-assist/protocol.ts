import type { StrokePoint } from "@ebook-reader/shared";

import type { LineReading } from "./decode";

export interface ReaderRequest {
  id: number;
  lines: StrokePoint[][][];
}

export type ReaderReply =
  { kind: "ready" } | { kind: "failed" } | { kind: "read"; id: number; readings: LineReading[] };
