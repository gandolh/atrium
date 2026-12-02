import { BUTTON } from "../components/button-styles";
import { cn } from "../lib/cn";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/Menu";
import { saveDownload } from "../lib/save-download";
import { latexPdfDownloadUrl, latexSourceDownloadUrl } from "./latex-api";

const ITEM = "block w-full cursor-default px-3 py-2 text-left text-sm outline-none max-[820px]:py-3";

export function ExportMenu({
  projectId,
  title,
  hasPdf,
  beforeSource,
  onSaveToGallery,
}: {
  projectId: string;
  title: string;
  hasPdf: boolean;
  beforeSource?: () => Promise<unknown>;
  onSaveToGallery: () => void;
}) {
  async function saveSource() {
    await beforeSource?.();
    saveDownload(latexSourceDownloadUrl(projectId));
  }

  return (
    <Menu modal={false}>
      <MenuTrigger aria-label={`Export ${title}`} className={cn(BUTTON, "shrink-0 gap-1.5 px-3")}>
        Export
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden className="h-4 w-4">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </MenuTrigger>
      <MenuPopup
        align="end"
        className="w-52 overflow-hidden rounded-card border border-line bg-paper-raised font-ui shadow-float"
      >
        <MenuItem onClick={() => void saveSource()} className={`${ITEM} text-ink data-[highlighted]:bg-paper-low`}>
          Download source (.zip)
        </MenuItem>
        <MenuItem
          disabled={!hasPdf}
          onClick={() => saveDownload(latexPdfDownloadUrl(projectId))}
          title={hasPdf ? undefined : "Compile the project first: there is no PDF yet"}
          className={`${ITEM} ${hasPdf ? "text-ink data-[highlighted]:bg-paper-low" : "cursor-not-allowed text-ink-variant"}`}
        >
          Download PDF
        </MenuItem>
        <MenuSeparator className="my-1 h-px bg-line-soft" />
        <MenuItem onClick={onSaveToGallery} className={`${ITEM} text-ink data-[highlighted]:bg-paper-low`}>
          Save to gallery…
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
