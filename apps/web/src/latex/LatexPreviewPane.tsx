import { Suspense, lazy, useState, type ReactNode } from "react";
import type { LatexCompileResult } from "@ebook-reader/shared";

import { ReaderChunkErrorBoundary } from "../reader/ReaderChunkErrorBoundary";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import type { LatexJumpTarget } from "./LatexEditor";
import type { PdfViewStatus } from "./LatexPdfView";

const LatexPdfView = lazy(() => import("./LatexPdfView").then((m) => ({ default: m.LatexPdfView })));

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;
const FIT_WIDTH = 1;
const MIN_ZOOM = ZOOM_STEPS[0];
const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];

function zoomIn(zoom: number): number {
  return ZOOM_STEPS.find((step) => step > zoom + 0.001) ?? MAX_ZOOM;
}

function zoomOut(zoom: number): number {
  return ZOOM_STEPS.findLast((step) => step < zoom - 0.001) ?? MIN_ZOOM;
}

export function LatexPreviewPane({
  pdfFile,
  pdfLoading,
  compiling,
  result,
  resultLoading,
  onJump,
  headerEnd,
}: {
  pdfFile: File | null;
  pdfLoading: boolean;
  compiling: boolean;
  result: LatexCompileResult | null | undefined;
  resultLoading: boolean;
  onJump: (target: LatexJumpTarget) => void;
  headerEnd?: ReactNode;
}) {
  const [zoom, setZoom] = useState(FIT_WIDTH);
  const [status, setStatus] = useState<PdfViewStatus | null>(null);

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b border-line bg-paper-raised px-page py-1.5">
        <h2 className="mr-auto font-ui text-sm leading-8 font-semibold text-ink">Preview</h2>
        {pdfFile && status && (
          <p className="font-ui text-xs font-medium text-ink-variant tabular-nums">
            Page {status.page} of {status.numPages}
          </p>
        )}
        {pdfFile && (
          <div role="group" aria-label="Zoom" className="flex items-center gap-0.5">
            <HeaderButton label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom(zoomOut)}>
              <MinusIcon />
            </HeaderButton>
            <span aria-live="polite" className="min-w-11 text-center font-ui text-xs font-medium text-ink tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <HeaderButton label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoomIn)}>
              <PlusIcon />
            </HeaderButton>
            <HeaderButton label="Fit width" onClick={() => setZoom(FIT_WIDTH)}>
              <FitWidthIcon />
            </HeaderButton>
          </div>
        )}
        {headerEnd}
      </div>

      <div className="relative min-h-0 flex-1">
        {pdfFile ? (
          <ReaderChunkErrorBoundary
            fallback={(retry) => (
              <PreviewNotice title="The preview didn't load">
                <button
                  type="button"
                  onClick={retry}
                  className="rounded-card border border-line-soft px-3 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Reload
                </button>
              </PreviewNotice>
            )}
          >
            <Suspense fallback={<PreviewNotice title="Preview">Loading the preview…</PreviewNotice>}>
              <LatexPdfView file={pdfFile} zoom={zoom} onStatus={setStatus} />
            </Suspense>
          </ReaderChunkErrorBoundary>
        ) : (
          <PreviewNotice title="Preview">
            {pdfLoading
              ? "Loading the last preview…"
              : compiling
                ? "Compiling…"
                : "Compile the project to see the PDF here, with any errors listed beneath it."}
          </PreviewNotice>
        )}
      </div>

      <DiagnosticsPanel result={result} loading={resultLoading} onJump={onJump} />
    </>
  );
}

function HeaderButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-card text-ink-variant transition-colors hover:bg-paper-low hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-variant motion-reduce:transition-none"
    >
      {children}
    </button>
  );
}

function icon(children: ReactNode) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {children}
    </svg>
  );
}

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const MinusIcon = () => icon(<path d="M5 12h14" {...stroke} />);
const PlusIcon = () => icon(<path d="M12 5v14M5 12h14" {...stroke} />);
const FitWidthIcon = () => icon(<path d="M3 12h18M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" {...stroke} />);

function PreviewNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      {children && <p className="max-w-xs font-ui text-sm text-ink-variant">{children}</p>}
    </div>
  );
}
