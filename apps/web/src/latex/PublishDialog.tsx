import { useState } from "react";
import { Link } from "@tanstack/react-router";

import { Dialog, DialogPopup, DialogTitle } from "../components/ui/Dialog";
import { DiagnosticsList } from "./DiagnosticsList";
import { latexErrorMessage, latexPublishCompileFailure } from "./latex-api";
import type { LatexJumpTarget } from "./LatexEditor";
import { usePublishLatexProject } from "./use-latex";

export function PublishDialog({
  open,
  onOpenChange,
  projectId,
  projectTitle,
  publishedBookId,
  flush,
  onJump,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectTitle: string;
  publishedBookId: string | null;
  flush: () => Promise<boolean>;
  onJump: (target: LatexJumpTarget) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const publish = usePublishLatexProject(projectId);

  const isRepublish = publishedBookId !== null;
  const busy = saving || publish.isPending;

  const closeDialog = () => {
    if (busy) return;
    onOpenChange(false);
    setSaveFailed(false);
    publish.reset();
  };

  const onConfirm = () => {
    if (busy) return;
    setSaveFailed(false);
    setSaving(true);
    void flush().then((saved) => {
      setSaving(false);
      if (saved) publish.mutate();
      else setSaveFailed(true);
    });
  };

  const onDiagnosticJump = (target: LatexJumpTarget) => {
    onOpenChange(false);
    publish.reset();
    onJump(target);
  };

  const compileFailure = publish.isError ? latexPublishCompileFailure(publish.error) : null;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) closeDialog();
        }}
      >
        <DialogPopup className="top-1/2 left-1/2 flex max-h-[85vh] w-[calc(100%-2.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-tile border border-line bg-paper-raised shadow-float">
          <div className="flex flex-col gap-2 p-6 pb-0">
            <DialogTitle className="font-display text-xl font-semibold text-ink">
              {publish.isSuccess
                ? "Saved"
                : isRepublish
                  ? `Save a new version of “${projectTitle}” to the gallery?`
                  : `Save “${projectTitle}” to the gallery?`}
            </DialogTitle>

            {!publish.isSuccess && !compileFailure && (
              <p className="font-ui text-sm text-ink-variant">
                {isRepublish
                  ? "This adds a new version to the existing library entry, not a second card. Readers see this version unless they open an older one."
                  : "This compiles the project and adds it to your library as a new entry. You can save again any time to add another version."}
              </p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-6 pt-4">
            {compileFailure ? (
              <div className="-mx-6 flex flex-col gap-2">
                <p className="px-6 font-ui text-sm text-ink-variant">
                  This document doesn't compile, so there's nothing to save. Fix these first, then try again.
                </p>
                <div className="border-t border-line-soft/60 bg-paper-low">
                  <DiagnosticsList result={compileFailure} loading={false} onJump={onDiagnosticJump} />
                </div>
              </div>
            ) : publish.isSuccess ? (
              <div className="flex flex-col gap-3">
                <p className="font-ui text-sm text-ink-variant">
                  Saved to the gallery as{" "}
                  <span className="font-semibold text-ink tabular-nums">version {publish.data.version.versionNo}</span>{" "}
                  of <span className="font-semibold text-ink">&ldquo;{publish.data.book.title}&rdquo;</span>.
                </p>
                <Link
                  to="/read"
                  search={{ book: publish.data.book.id, format: "pdf" }}
                  className="w-fit rounded-card border border-line-soft px-3 py-1.5 font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Open in the library
                </Link>
              </div>
            ) : publish.isError ? (
              <p role="alert" className="font-ui text-sm text-danger">
                {latexErrorMessage(publish.error, "Couldn't save this project to the gallery. Try again.")}
              </p>
            ) : saveFailed ? (
              <p role="alert" className="font-ui text-sm text-danger">
                Your latest changes couldn't be saved, so this would save an older draft. Nothing was saved. Try again.
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line-soft/60 p-4">
            {publish.isSuccess ? (
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-sm bg-ink-fill px-4 py-1.5 font-ui text-sm font-semibold text-on-ink-fill transition hover:opacity-90"
              >
                Done
              </button>
            ) : compileFailure ? (
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-card px-3 py-1.5 font-ui text-sm text-ink-variant transition hover:text-ink"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  data-autofocus
                  type="button"
                  disabled={busy}
                  onClick={closeDialog}
                  className="rounded-card px-3 py-1.5 font-ui text-sm text-ink-variant transition hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onConfirm}
                  className="rounded-sm bg-ink-fill px-4 py-1.5 font-ui text-sm font-semibold text-on-ink-fill transition hover:opacity-90 disabled:opacity-50"
                >
                  {publish.isPending || saving ? "Saving…" : "Save to gallery"}
                </button>
              </>
            )}
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
