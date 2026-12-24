import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  NOTE_TOOL_LABELS,
  PAGE_ORIENTATIONS,
  PAGE_TEMPLATES,
  type PageOrientation,
  type PageTemplate,
} from "@ebook-reader/shared";

import { RadioGroup, RadioItem } from "./components/ui/RadioGroup";
import { Toggle } from "./components/ui/Toggle";
import { cssToken } from "./lib/tokens";
import {
  EraserIcon,
  HandwritingIcon,
  HighlighterIcon,
  PageBlankIcon,
  PageGridIcon,
  PageLandscapeIcon,
  PagePortraitIcon,
  PageRuledIcon,
  PlusIcon,
} from "./icons";
import { CustomColorSwatch } from "./ColorPicker";
import { NibSlot } from "./NibPicker";
import { isRefused, LANDSCAPE_REFUSED, pickOrientation, REFUSAL_VISIBLE_MS } from "./orientation-refusal";
import { INKS, THICKNESS, type NoteKitTool } from "./tools";
import { ToolFold, useToolsFold } from "./ToolFold";
import type { NoteKit } from "./use-note-kit";

const PAGES = "flex items-center gap-0.5 rounded-chip bg-paper-low px-1.5 py-1 font-ui text-xs text-ink-variant";

export interface NoteToolbarProps {
  kit: NoteKit;
  customColor?: string | null;
  onCustomColorChange?: (color: string) => void;
}

export function NoteToolbar({ kit, customColor, onCustomColorChange }: NoteToolbarProps) {
  const [ownCustom, setOwnCustom] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ reason: string; stamp: string } | null>(null);
  const folds = useToolsFold();
  const custom = customColor === undefined ? ownCustom : customColor;
  const {
    tool,
    setTool,
    nib,
    setNib,
    color,
    setColor,
    thicknessIndex: thickness,
    setThicknessIndex: setThickness,
    setPageTemplate: setTemplate,
    setPageOrientation: setOrientation,
    canTurnLandscape,
    pageIndex,
    pageCount,
    prevPage: onPrevPage,
    nextPage: onNextPage,
    addPage: onAddPage,
  } = kit;
  const template = kit.page.template;
  const orientation = kit.page.orientation;
  const stamp = [tool, nib, color, thickness, template, orientation, pageIndex, pageCount].join("|");
  const refusal = refused?.stamp === stamp ? refused.reason : null;
  useEffect(() => {
    if (!refusal) return;
    const timer = setTimeout(() => setRefused(null), REFUSAL_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [refusal]);
  const tools: { value: NoteKitTool; label: string; icon: ReactNode }[] = [
    { value: "highlighter", label: NOTE_TOOL_LABELS.highlighter, icon: <HighlighterIcon /> },
    { value: "eraser", label: "Eraser", icon: <EraserIcon /> },
    { value: "text", label: "Text", icon: <span className="font-display text-lg leading-none font-semibold">T</span> },
  ];
  const inks = useMemo(() => INKS.map((i) => ({ ...i, value: cssToken(i.token) })), []);
  const templates: Record<PageTemplate, { label: string; icon: ReactNode }> = {
    blank: { label: "Blank page", icon: <PageBlankIcon /> },
    ruled: { label: "Ruled page", icon: <PageRuledIcon /> },
    grid: { label: "Grid page", icon: <PageGridIcon /> },
  };
  const orientations: Record<PageOrientation, { label: string; icon: ReactNode }> = {
    portrait: { label: "Portrait page", icon: <PagePortraitIcon /> },
    landscape: { label: "Landscape page", icon: <PageLandscapeIcon /> },
  };
  const toolsGroup = (
    <RadioGroup
      label="Tool"
      value={tool}
      onValueChange={setTool}
      className="flex items-center gap-1 rounded-sm border border-line-soft/60 bg-paper-low p-0.5"
    >
      <NibSlot
        nib={nib}
        active={tool === nib}
        color={color}
        onSelect={(next) => {
          setNib(next);
          setTool(next);
        }}
      />
      {tools.map((t) => (
        <RadioItem
          key={t.value}
          value={t.value}
          aria-label={t.label}
          title={t.label}
          className="grid h-11 w-11 place-items-center rounded-card text-ink-variant transition hover:not-data-checked:text-ink focus-visible:outline-2 focus-visible:outline-accent data-checked:bg-paper-raised data-checked:text-accent data-checked:shadow-sm md:h-9 md:w-10"
        >
          {t.icon}
        </RadioItem>
      ))}
    </RadioGroup>
  );
  const coloursGroup = (
    <div className="flex items-center md:gap-1.5">
      <RadioGroup label="Color" value={color} onValueChange={setColor} className="flex items-center md:gap-1.5">
        {inks.map((ink) => (
          <RadioItem
            key={ink.token}
            value={ink.value}
            aria-label={ink.name}
            className="group grid h-11 w-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent md:h-6 md:w-6"
          >
            <span
              className="block size-6 rounded-full ring-1 ring-black/10 transition group-data-checked:outline-2 group-data-checked:outline-offset-2 group-data-checked:outline-accent"
              style={{ background: `var(${ink.token})` }}
            />
          </RadioItem>
        ))}
      </RadioGroup>
      <CustomColorSwatch
        color={custom}
        active={custom !== null && color === custom}
        onActivate={() => custom && setColor(custom)}
        onPick={(hex) => {
          setColor(hex);
          setOwnCustom(hex);
          onCustomColorChange?.(hex);
        }}
      />
    </div>
  );
  const thicknessGroup = (
    <RadioGroup
      label="Thickness"
      value={String(thickness)}
      onValueChange={(next) => setThickness(Number(next))}
      className="flex items-center gap-1 rounded-sm border border-line-soft/60 bg-paper-low p-0.5"
    >
      {THICKNESS.map((_, i) => (
        <RadioItem
          key={i}
          value={String(i)}
          aria-label={`Thickness ${i + 1}`}
          className="grid h-11 w-11 place-items-center rounded-card transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-accent data-checked:bg-paper-raised data-checked:shadow-sm md:h-9 md:w-9"
        >
          <span className="rounded-full bg-ink" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
        </RadioItem>
      ))}
    </RadioGroup>
  );
  const templatesGroup = (
    <RadioGroup
      label="Page background"
      value={template}
      onValueChange={setTemplate}
      className="flex items-center gap-1 rounded-sm border border-line-soft/60 bg-paper-low p-0.5"
    >
      {PAGE_TEMPLATES.map((value: PageTemplate) => {
        const { label, icon } = templates[value];
        return (
          <RadioItem
            key={value}
            value={value}
            aria-label={label}
            title={label}
            className="grid h-11 w-11 place-items-center rounded-card text-ink-variant transition hover:not-data-checked:text-ink focus-visible:outline-2 focus-visible:outline-accent data-checked:bg-paper-raised data-checked:text-accent data-checked:shadow-sm md:h-9 md:w-9"
          >
            {icon}
          </RadioItem>
        );
      })}
    </RadioGroup>
  );
  const orientationsGroup = (
    <RadioGroup
      label="Page orientation"
      value={orientation}
      onValueChange={(next) => {
        const pick = pickOrientation(next, orientation, canTurnLandscape);
        setRefused(pick.reason ? { reason: pick.reason, stamp } : null);
        if (pick.apply) setOrientation(next);
      }}
      className="flex items-center gap-1 rounded-sm border border-line-soft/60 bg-paper-low p-0.5"
    >
      {PAGE_ORIENTATIONS.map((value: PageOrientation) => {
        const { label, icon } = orientations[value];
        const refused = isRefused(value, orientation, canTurnLandscape);
        return (
          <RadioItem
            key={value}
            value={value}
            aria-disabled={refused ? "true" : undefined}
            aria-label={label}
            title={refused ? LANDSCAPE_REFUSED : label}
            className="grid h-11 w-11 place-items-center rounded-card text-ink-variant transition hover:not-data-checked:not-aria-disabled:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-40 data-checked:bg-paper-raised data-checked:text-accent data-checked:shadow-sm md:h-9 md:w-9"
          >
            {icon}
          </RadioItem>
        );
      })}
    </RadioGroup>
  );
  const pageButtons = (
    <>
      <button
        type="button"
        disabled={pageIndex === 0}
        onClick={onPrevPage}
        className="grid h-11 w-9 place-items-center text-base focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30 md:h-9"
        aria-label="Previous page"
      >
        ‹
      </button>
      <span className="tabular-nums" aria-label={`Page ${pageIndex + 1} of ${pageCount}`}>
        {pageIndex + 1}/{pageCount}
      </span>
      <button
        type="button"
        disabled={pageIndex === pageCount - 1}
        onClick={onNextPage}
        className="grid h-11 w-9 place-items-center text-base focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30 md:h-9"
        aria-label="Next page"
      >
        ›
      </button>
      <button
        type="button"
        onClick={onAddPage}
        title="Add page"
        className="ml-1 grid h-11 w-10 place-items-center border-l border-line-soft/50 pl-0.5 text-accent focus-visible:outline-2 focus-visible:outline-accent md:h-9 md:w-9"
        aria-label="Add page"
      >
        <PlusIcon />
      </button>
    </>
  );
  if (folds) {
    return (
      <ToolFold
        tools={toolsGroup}
        ink={{ color, thickness }}
        colours={coloursGroup}
        thickness={thicknessGroup}
        pages={<div className={PAGES}>{pageButtons}</div>}
        paper={
          <>
            {templatesGroup}
            {orientationsGroup}
          </>
        }
        refusal={refusal}
        assist={{ on: kit.writingAssist, onChange: kit.setWritingAssist, status: kit.assistStatus }}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line-soft/50 px-4 py-2.5">
      {toolsGroup}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-sm border border-line-soft/60 bg-paper-low p-0.5">
          <Toggle
            pressed={kit.writingAssist}
            onPressedChange={kit.setWritingAssist}
            aria-label="Handwriting to text"
            title="Handwriting to text"
            className="grid h-11 w-11 place-items-center rounded-card text-ink-variant transition hover:not-data-pressed:text-ink focus-visible:outline-2 focus-visible:outline-accent data-pressed:bg-paper-raised data-pressed:text-accent data-pressed:shadow-sm md:h-9 md:w-10"
          >
            <HandwritingIcon />
          </Toggle>
        </div>
        <span role="status" className="max-w-xs font-ui text-xs text-ink-variant">
          {kit.assistStatus}
        </span>
      </div>

      {coloursGroup}

      {thicknessGroup}

      {templatesGroup}

      <div className="flex flex-wrap items-center gap-2">
        {orientationsGroup}
        <span role="status" className="max-w-xs font-ui text-xs text-ink-variant">
          {refusal}
        </span>
      </div>

      <div className={`ml-auto ${PAGES}`}>{pageButtons}</div>
    </div>
  );
}
