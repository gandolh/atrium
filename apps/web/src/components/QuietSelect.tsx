export function QuietSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  stacked = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  stacked?: boolean;
}) {
  const control = (
    <span className="relative inline-flex items-center">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="quiet-select flex h-9 appearance-none items-center rounded-card border border-outline bg-paper-raised pr-8 pl-3 font-ui text-ui font-medium text-ink transition hover:bg-paper-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:h-11 max-[820px]:text-input-phone"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronGlyph className="pointer-events-none absolute right-2.5 h-4 w-4 text-ink-variant" />
    </span>
  );

  if (stacked) {
    return (
      <label className="flex flex-col gap-1.5">
        <span className="font-ui text-ui font-medium text-ink-variant">{label}</span>
        {control}
      </label>
    );
  }

  return (
    <label className="flex items-center gap-2 font-ui text-ui font-medium text-ink-variant">
      {label}
      {control}
    </label>
  );
}

function ChevronGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
    </svg>
  );
}
