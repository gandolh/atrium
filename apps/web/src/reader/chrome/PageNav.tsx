export function PageNav({
  onPrev,
  onNext,
  canPrev,
  canNext,
  chromeVisible = true,
}: {
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
  chromeVisible?: boolean;
}) {
  return (
    <>
      <FlipButton
        side="left"
        label="Previous page"
        onClick={onPrev}
        disabled={!canPrev}
        chromeVisible={chromeVisible}
      />
      <FlipButton side="right" label="Next page" onClick={onNext} disabled={!canNext} chromeVisible={chromeVisible} />
    </>
  );
}

function FlipButton({
  side,
  label,
  onClick,
  disabled,
  chromeVisible,
}: {
  side: "left" | "right";
  label: string;
  onClick: () => void;
  disabled: boolean;
  chromeVisible: boolean;
}) {
  const isLeft = side === "left";
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      tabIndex={-1}
      className={`absolute top-1/2 z-raised grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-reader-border/60 bg-reader-surface/70 text-reader-fg/80 shadow-sm backdrop-blur-sm transition outline-none hover:bg-reader-surface/90 hover:text-reader-fg focus:outline-none focus-visible:outline-none active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-none [@media(max-width:739px)]:hidden ${
        isLeft
          ? "left-[max(0.5rem,env(safe-area-inset-left))] sm:left-[max(1rem,env(safe-area-inset-left))]"
          : "right-[max(0.5rem,env(safe-area-inset-right))] sm:right-[max(1rem,env(safe-area-inset-right))]"
      } ${chromeVisible ? "" : "pointer-coarse:pointer-events-none pointer-coarse:opacity-0"}`}
    >
      <Chevron dir={side} />
    </button>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={dir === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
