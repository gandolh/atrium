import { PlusIcon } from "./icons";
import type { NoteKit } from "./use-note-kit";

export interface NewPageBannerProps {
  kit: NoteKit;
}

export function NewPageBanner({ kit }: NewPageBannerProps) {
  return (
    <button
      type="button"
      onClick={kit.addPage}
      className="flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-card border border-dashed border-line bg-paper-raised font-ui text-sm font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <PlusIcon className="h-4 w-4" />
      New page
    </button>
  );
}
