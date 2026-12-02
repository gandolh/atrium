import { useMemo, type ReactNode } from "react";
import { NOTE_TOOL_LABELS, PAGE_TEMPLATES, type PageTemplate } from "@ebook-reader/shared";

import { RadioGroup, RadioItem } from "./components/ui/RadioGroup";
import { cssToken } from "./lib/tokens";
import { EraserIcon, HighlighterIcon, PageBlankIcon, PageGridIcon, PageRuledIcon, PlusIcon } from "./icons";
import { NibSlot } from "./NibPicker";
import { INKS, THICKNESS, type NoteKitTool } from "./tools";
import type { NoteKit } from "./use-note-kit";

export interface NoteToolbarProps {
  kit: NoteKit;
}

export function NoteToolbar({ kit }: NoteToolbarProps) {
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
    pageIndex,
    pageCount,
    prevPage: onPrevPage,
    nextPage: onNextPage,
    addPage: onAddPage,
  } = kit;
  const template = kit.page.template;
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
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line-soft/50 px-4 py-2.5">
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

      <RadioGroup label="Color" value={color} onValueChange={setColor} className="flex items-center gap-1.5">
        {inks.map((ink) => (
          <RadioItem
            key={ink.token}
            value={ink.value}
            aria-label={ink.name}
            className="block h-6 w-6 rounded-full ring-1 ring-black/10 transition data-checked:outline-2 data-checked:outline-offset-2 data-checked:outline-accent"
            style={{ background: `var(${ink.token})` }}
          />
        ))}
      </RadioGroup>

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

      <div className="ml-auto flex items-center gap-0.5 rounded-chip bg-paper-low px-1.5 py-1 font-ui text-xs text-ink-variant">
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
      </div>
    </div>
  );
}
