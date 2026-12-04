import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { NOTE_NIBS, type Stroke, type TextBox } from "@ebook-reader/shared";

import type { NoteKit } from "../use-note-kit";
import type { LineReading } from "./decode";
import { boxOf, splitLines } from "./lines";
import type { ReaderReply, ReaderRequest } from "./protocol";

const READ_PAUSE_MS = 1500;
const CONFIDENCE_GATE = 0.85;
const STATUS_VISIBLE_MS = 4000;
const TEXT_SIZE = 0.03;
const BOX_SLACK = 0.05;
const MIN_BOX_WIDTH = 0.2;

const LOADING_STATUS = "Getting the handwriting reader (23 MB)…";
const FAILED_STATUS = "The handwriting reader didn't load. Check the connection and switch it on again.";
const UNCLEAR_STATUS = "Couldn't read that clearly; the ink stays.";

const NIBS = new Set<string>(NOTE_NIBS);

interface Reader {
  worker: Worker;
  ready: boolean;
  waiting: Stroke[][][];
  sent: Map<number, Stroke[][]>;
}

function textBoxFor(line: readonly Stroke[], text: string): TextBox {
  const box = boxOf(line);
  return {
    id: crypto.randomUUID(),
    x: box.minX,
    y: box.minY,
    w: Math.min(Math.max(box.maxX - box.minX + BOX_SLACK, MIN_BOX_WIDTH), 1 - box.minX),
    text,
    size: TEXT_SIZE,
  };
}

export interface HandwritingReader {
  onPointerDown: () => void;
  onPointerUp: (stroke: Stroke | null) => void;
}

export function useHandwritingReader(kit: NoteKit): HandwritingReader {
  const kitRef = useRef(kit);
  useLayoutEffect(() => {
    kitRef.current = kit;
  });
  const readerRef = useRef<Reader | null>(null);
  const groupRef = useRef<Stroke[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextIdRef = useRef(0);

  const cancelTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const forgetGroup = useCallback(() => {
    cancelTimer();
    groupRef.current = [];
  }, [cancelTimer]);

  const stop = useCallback(() => {
    forgetGroup();
    readerRef.current?.worker.terminate();
    readerRef.current = null;
  }, [forgetGroup]);

  const flashStatus = useCallback((message: string) => {
    const { setAssistStatus } = kitRef.current;
    setAssistStatus(message);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setAssistStatus((current) => (current === message ? null : current));
    }, STATUS_VISIBLE_MS);
  }, []);

  const apply = useCallback(
    (lines: Stroke[][], readings: LineReading[]) => {
      const current = kitRef.current;
      const onPage = new Set(current.page.strokes);
      const converted: { line: Stroke[]; box: TextBox }[] = [];
      let unclear = false;
      lines.forEach((line, i) => {
        const reading = readings[i];
        if (!reading || !line.every((stroke) => onPage.has(stroke))) return;
        if (reading.confidence >= CONFIDENCE_GATE && reading.text) {
          converted.push({ line, box: textBoxFor(line, reading.text) });
        } else {
          unclear = true;
        }
      });
      if (converted.length) {
        const gone = new Set(converted.flatMap(({ line }) => line));
        current.beginChange();
        current.mutatePage((page) => ({
          ...page,
          strokes: page.strokes.filter((stroke) => !gone.has(stroke)),
          texts: [...page.texts, ...converted.map(({ box }) => box)],
        }));
      }
      if (unclear) flashStatus(UNCLEAR_STATUS);
    },
    [flashStatus],
  );

  const send = useCallback((reader: Reader, lines: Stroke[][]) => {
    const id = nextIdRef.current++;
    reader.sent.set(id, lines);
    const request: ReaderRequest = { id, lines: lines.map((line) => line.map((stroke) => stroke.points)) };
    reader.worker.postMessage(request);
  }, []);

  const start = useCallback(() => {
    if (readerRef.current) return readerRef.current;
    const worker = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
    const reader: Reader = { worker, ready: false, waiting: [], sent: new Map() };
    readerRef.current = reader;
    kitRef.current.setAssistStatus(LOADING_STATUS);
    const fail = () => {
      if (readerRef.current !== reader) return;
      stop();
      kitRef.current.setWritingAssist(false);
      kitRef.current.setAssistStatus(FAILED_STATUS);
    };
    worker.addEventListener("error", fail);
    worker.addEventListener("message", (event: MessageEvent<ReaderReply>) => {
      if (readerRef.current !== reader) return;
      const message = event.data;
      if (message.kind === "failed") return fail();
      if (message.kind === "ready") {
        reader.ready = true;
        kitRef.current.setAssistStatus((current) => (current === LOADING_STATUS ? null : current));
        for (const lines of reader.waiting.splice(0)) send(reader, lines);
        return;
      }
      const lines = reader.sent.get(message.id);
      reader.sent.delete(message.id);
      if (lines) apply(lines, message.readings);
    });
    return reader;
  }, [apply, send, stop]);

  const read = useCallback(() => {
    timerRef.current = null;
    const group = groupRef.current;
    groupRef.current = [];
    if (!group.length) return;
    const reader = start();
    const lines = splitLines(group);
    if (reader.ready) send(reader, lines);
    else reader.waiting.push(lines);
  }, [send, start]);

  const wasOn = useRef(kit.writingAssist);
  useEffect(() => {
    if (!kit.writingAssist) stop();
    else if (!wasOn.current) start();
    wasOn.current = kit.writingAssist;
  }, [kit.writingAssist, start, stop]);

  useEffect(() => forgetGroup(), [kit.pageIndex, kit.tool, forgetGroup]);

  useEffect(
    () => () => {
      stop();
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    },
    [stop],
  );

  const onPointerDown = useCallback(() => cancelTimer(), [cancelTimer]);

  const onPointerUp = useCallback(
    (stroke: Stroke | null) => {
      if (!kitRef.current.writingAssist) return;
      if (stroke && NIBS.has(stroke.tool)) {
        groupRef.current.push(stroke);
        start();
      }
      if (!groupRef.current.length) return;
      cancelTimer();
      timerRef.current = setTimeout(read, READ_PAUSE_MS);
    },
    [cancelTimer, read, start],
  );

  return { onPointerDown, onPointerUp };
}
