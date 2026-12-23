import { useReaderStore } from "../../store/reader-store";
import { ToolbarButton } from "./ReaderToolbar";

export function PageModeToggle({ isRow }: { isRow?: boolean }) {
  const pageMode = useReaderStore((s) => s.pageMode);
  const togglePageMode = useReaderStore((s) => s.togglePageMode);
  const isScroll = pageMode === "scroll";

  return (
    <ToolbarButton
      label={isScroll ? "Switch to paged view" : "Switch to scroll view"}
      onClick={togglePageMode}
      active={isScroll}
      isRow={isRow}
    >
      {isScroll ? <PagedIcon /> : <ScrollIcon />}
    </ToolbarButton>
  );
}

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function PagedIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6" y="4" width="12" height="16" rx="1.5" {...stroke} />
      <path d="M9 9h6M9 12h6M9 15h4" {...stroke} />
    </svg>
  );
}

function ScrollIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3h10M7 21h10" {...stroke} />
      <rect x="6" y="7" width="12" height="10" rx="1.5" {...stroke} />
      <path d="M12 9.5v5m0 0l-1.75-1.75M12 14.5l1.75-1.75" {...stroke} />
    </svg>
  );
}
