import type { ReactNode } from "react";

function Icon({ children, className = "h-5 w-5" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function HighlighterIcon() {
  return (
    <Icon>
      <path d="M14.5 4.5 L19.5 9.5 L11 18 L6 13 Z" />
      <path d="M6 13 L4.5 18.5 L10 17.5" />
      <path d="M12 20 H20" />
    </Icon>
  );
}

export function EraserIcon() {
  return (
    <Icon>
      <path d="M8 19 L4.5 15.5 L14 6 L19.5 11.5 L12 19 Z" />
      <path d="M9.5 10.5 L15 16" />
      <path d="M12 19 H20" />
    </Icon>
  );
}

export function PageBlankIcon() {
  return (
    <Icon>
      <rect x="5" y="3.5" width="14" height="17" rx="1.5" />
    </Icon>
  );
}

export function PageRuledIcon() {
  return (
    <Icon>
      <rect x="5" y="3.5" width="14" height="17" rx="1.5" />
      <path d="M8.5 9 H15.5 M8.5 12.5 H15.5 M8.5 16 H15.5" />
    </Icon>
  );
}

export function PageGridIcon() {
  return (
    <Icon>
      <rect x="5" y="3.5" width="14" height="17" rx="1.5" />
      <path d="M5 9.2 H19 M5 14.8 H19 M12 3.5 V20.5" />
    </Icon>
  );
}

export function PagePortraitIcon() {
  return (
    <Icon>
      <path d="M6 3.5 H14 L18 7.5 V20.5 H6 Z" />
      <path d="M14 3.5 V7.5 H18" />
    </Icon>
  );
}

export function PageLandscapeIcon() {
  return (
    <Icon>
      <path d="M3.5 6 H16.5 L20.5 10 V18 H3.5 Z" />
      <path d="M16.5 6 V10 H20.5" />
    </Icon>
  );
}

export function CloseIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M6 6 L18 18 M18 6 L6 18" />
    </Icon>
  );
}

export function ChevronDownIcon() {
  return (
    <Icon className="h-4 w-4">
      <path d="M6 9.5 L12 15.5 L18 9.5" />
    </Icon>
  );
}

export function PlusIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M12 5 V19 M5 12 H19" />
    </Icon>
  );
}

export function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="19" cy="12" r="1.9" />
    </svg>
  );
}

export function HandwritingIcon() {
  return (
    <Icon>
      <path d="M2.5 15.5 C3.8 12.2 5.2 11.2 6 12.4 C6.8 13.6 5.4 16.6 7 16.6 C8.4 16.6 9.2 13.4 11 12.8" />
      <path d="M13.5 6 H21 M13.5 6 V7.75 M21 6 V7.75 M17.25 6 V18.5 M15.5 18.5 H19" />
    </Icon>
  );
}
