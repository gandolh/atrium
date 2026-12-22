export function ChangedElsewhereBanner({
  subject,
  onLoad,
  onKeep,
  className = "",
}: {
  subject: string;
  onLoad: () => void;
  onKeep: () => void;
  className?: string;
}) {
  return (
    <div
      role="region"
      aria-label="Changed somewhere else"
      className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-paper-low py-2 ${className}`}
    >
      <p role="alert" className="min-w-0 flex-1 font-ui text-sm font-semibold text-ink">
        {subject} was changed somewhere else.
      </p>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={onLoad}
          className="rounded-card border border-line-soft px-3 py-1 font-ui text-xs font-semibold text-ink transition hover:bg-paper-container focus-visible:outline-2 focus-visible:outline-accent"
        >
          Load that text
        </button>
        <button
          type="button"
          onClick={onKeep}
          className="rounded-card px-3 py-1 font-ui text-xs font-medium text-ink-variant transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          Keep mine
        </button>
      </div>
    </div>
  );
}
