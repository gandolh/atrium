import { BUTTON } from "../components/button-styles";
import { cn } from "../lib/cn";
import type { NoteSaveStatus } from "./use-notes";

const TIME = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

const FAILURE: Record<Exclude<NoteSaveStatus, "saved">, string> = {
  failing: "Not saved, retrying",
  "too-large": "Not saved, too large",
  changed: "Not saved",
};

function SpinnerIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 motion-safe:animate-spin"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 4 A8 8 0 1 1 4 12" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 max-[380px]:hidden"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5 L10 17.5 L19 7" />
    </svg>
  );
}

export function SaveButton({
  status,
  saving,
  dirty,
  savedAt,
  onSave,
}: {
  status: NoteSaveStatus;
  saving: boolean;
  dirty: boolean;
  savedAt: string | null;
  onSave: () => void;
}) {
  const failing = status !== "saved";
  const at = savedAt ? new Date(savedAt) : null;
  const confirmed = !saving && !dirty && !failing && at !== null && !Number.isNaN(at.getTime());
  const label = saving ? "Saving…" : confirmed ? `Saved ${TIME.format(at)}` : "Save";
  return (
    <>
      <span
        role="status"
        className={
          failing && !saving
            ? "font-ui text-xs text-danger max-[380px]:order-last max-[380px]:w-full max-[380px]:text-right"
            : "sr-only"
        }
      >
        {failing && !saving ? FAILURE[status] : confirmed ? label : ""}
      </span>
      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        aria-label={label}
        title={confirmed ? `Saved on ${DAY.format(at)} at ${TIME.format(at)}` : "Save now (Ctrl+S)"}
        className={cn(BUTTON, "px-2.5 max-[380px]:ml-auto md:h-9", saving && "disabled:opacity-100")}
      >
        {saving ? <SpinnerIcon /> : confirmed ? <CheckIcon /> : null}
        {label}
      </button>
    </>
  );
}
