import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/Menu";
import { saveDownload } from "../lib/save-download";
import { latexPdfDownloadUrl, latexSourceDownloadUrl } from "./latex-api";

const ITEM = "block w-full cursor-default px-3 py-2 text-left text-sm outline-none";

/**
 * Save a draft to the computer: its source as a zip, or the PDF of the last good compile.
 *
 * The PDF item is disabled, with the reason on its title, while the draft has never compiled. `beforeSource` runs
 * first for the source (the editor flushes its pending buffer so the zip holds what is on screen).
 */
export function DownloadMenu({
  projectId,
  title,
  hasPdf,
  beforeSource,
  triggerClassName,
}: {
  projectId: string;
  /** The draft's name, for the trigger's accessible label. */
  title: string;
  hasPdf: boolean;
  beforeSource?: () => Promise<unknown>;
  triggerClassName: string;
}) {
  async function saveSource() {
    await beforeSource?.();
    saveDownload(latexSourceDownloadUrl(projectId));
  }

  return (
    <Menu modal={false}>
      <MenuTrigger aria-label={`Download ${title}`} className={triggerClassName}>
        Download
      </MenuTrigger>
      <MenuPopup
        align="end"
        className="w-48 overflow-hidden rounded-card border border-line bg-paper-raised font-ui shadow-float"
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
      </MenuPopup>
    </Menu>
  );
}
