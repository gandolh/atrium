import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import type { TextBox } from "@ebook-reader/shared";

import { CloseIcon } from "./icons";

export function TextBoxView({
  box,
  width,
  editable,
  onBeginChange,
  onChange,
  onRemove,
}: {
  box: TextBox;
  width: number;
  editable: boolean;
  onBeginChange: () => void;
  onChange: (patch: Partial<TextBox>) => void;
  onRemove: () => void;
}) {
  const dragging = useRef<{ dx: number; dy: number } | null>(null);

  function onGripDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.stopPropagation();
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* non-fatal */
    }
    onBeginChange();
    dragging.current = { dx: e.clientX - box.x * width, dy: e.clientY - box.y * width };
  }
  function onGripMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragging.current) return;
    onChange({ x: (e.clientX - dragging.current.dx) / width, y: (e.clientY - dragging.current.dy) / width });
  }
  function onGripUp() {
    dragging.current = null;
  }

  return (
    <div
      data-textbox
      className="absolute"
      style={{ left: box.x * width, top: box.y * width, width: box.w * width }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {editable && (
        <div className="absolute -top-6 left-0 flex items-center gap-1">
          <button
            type="button"
            aria-label="Move text box"
            onPointerDown={onGripDown}
            onPointerMove={onGripMove}
            onPointerUp={onGripUp}
            className="cursor-move touch-none rounded-sm bg-accent/90 px-1.5 text-xs text-white"
          >
            ⠿
          </button>
          <button
            type="button"
            aria-label="Delete text box"
            onClick={() => {
              onBeginChange();
              onRemove();
            }}
            className="grid h-6 w-6 place-items-center rounded-sm bg-danger/90 text-white"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <textarea
        value={box.text}
        readOnly={!editable}
        onChange={(e) => onChange({ text: e.target.value })}
        onFocus={onBeginChange}
        rows={1}
        placeholder={editable ? "Type…" : ""}
        className="w-full resize-none bg-transparent leading-snug text-note-sheet-ink outline-none"
        style={{ fontSize: box.size * width, fontFamily: "var(--font-ui)" }}
      />
    </div>
  );
}
