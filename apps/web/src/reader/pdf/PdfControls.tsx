import type { ReactNode } from "react";

import { PageModeToggle, PhoneSettings, ToolbarButton } from "../chrome";

export function PdfNavControls({
  hasToc,
  onOpenToc,
  onOpenSearch,
}: {
  hasToc: boolean;
  onOpenToc: () => void;
  onOpenSearch: () => void;
}) {
  return (
    <>
      {hasToc && (
        <ToolbarButton label="Table of contents" onClick={onOpenToc}>
          <TocIcon />
        </ToolbarButton>
      )}
      <ToolbarButton label="Search in book" onClick={onOpenSearch}>
        <SearchIcon />
      </ToolbarButton>
    </>
  );
}

interface PdfView {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  inverted: boolean;
  onToggleInvert: () => void;
}

// The bar is as wide as it gets from 896 px on. Below that the percentage would cut the page field.
export function PdfViewControls({
  onFitWidth,
  settingsTrigger,
  ...view
}: PdfView & { onFitWidth: () => void; settingsTrigger?: ReactNode }) {
  return (
    <>
      <div className="hidden items-center gap-1 sm:flex">
        <ZoomControls {...view} percentClass="hidden min-[896px]:inline" />
        <ToolbarButton label="Fit width" onClick={onFitWidth}>
          <FitWidthIcon />
        </ToolbarButton>
        <InvertControl {...view} />
      </div>
      {settingsTrigger}
    </>
  );
}

export function PdfPhoneSettings(view: PdfView) {
  return (
    <PhoneSettings>
      <div className="flex items-center justify-between gap-3 pl-2">
        <span className="text-sm">Zoom</span>
        <span className="flex items-center gap-1">
          <ZoomControls {...view} />
        </span>
      </div>
      <InvertControl {...view} isRow />
      <PageModeToggle isRow />
    </PhoneSettings>
  );
}

function ZoomControls({ zoom, onZoomIn, onZoomOut, percentClass = "" }: PdfView & { percentClass?: string }) {
  return (
    <>
      <ToolbarButton label="Zoom out" onClick={onZoomOut} disabled={zoom <= 0.5}>
        <MinusIcon />
      </ToolbarButton>
      <span className={`min-w-12 text-center text-xs text-reader-fg/80 tabular-nums ${percentClass}`}>
        {Math.round(zoom * 100)}%
      </span>
      <ToolbarButton label="Zoom in" onClick={onZoomIn} disabled={zoom >= 3}>
        <PlusIcon />
      </ToolbarButton>
    </>
  );
}

function InvertControl({ inverted, onToggleInvert, isRow }: PdfView & { isRow?: boolean }) {
  return (
    <ToolbarButton label="Invert colors (dark)" onClick={onToggleInvert} active={inverted} isRow={isRow}>
      <InvertIcon />
    </ToolbarButton>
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
const InvertIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" {...stroke} />
      <path d="M12 3a9 9 0 000 18z" fill="currentColor" />
    </>,
  );
const TocIcon = () => icon(<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" {...stroke} />);
const SearchIcon = () =>
  icon(
    <>
      <circle cx="11" cy="11" r="7" {...stroke} />
      <path d="M21 21l-4.3-4.3" {...stroke} />
    </>,
  );
