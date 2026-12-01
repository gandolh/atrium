import { Suspense, lazy, type ReactNode } from "react";
import type { LatexCompileResult } from "@ebook-reader/shared";

import { ReaderChunkErrorBoundary } from "../reader/ReaderChunkErrorBoundary";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import type { LatexJumpTarget } from "./LatexEditor";
import { usePreviewReaderIsolation } from "./use-preview-reader-isolation";

const PdfReader = lazy(() => import("../reader/pdf").then((m) => ({ default: m.PdfReader })));

export function LatexPreviewPane({
  pdfFile,
  pdfLoading,
  compiling,
  result,
  resultLoading,
  onJump,
}: {
  pdfFile: File | null;
  pdfLoading: boolean;
  compiling: boolean;
  result: LatexCompileResult | null | undefined;
  resultLoading: boolean;
  onJump: (target: LatexJumpTarget) => void;
}) {
  usePreviewReaderIsolation();

  return (
    <>
      <div className="relative min-h-0 flex-1 [contain:layout]">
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
            <Suspense fallback={<PreviewNotice title="Preview">Loading the reader…</PreviewNotice>}>
              <PdfReader file={pdfFile} />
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

function PreviewNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      {children && <p className="max-w-xs font-ui text-sm text-ink-variant">{children}</p>}
    </div>
  );
}
