import { Link } from "@tanstack/react-router";
import type { MediaKind } from "@ebook-reader/shared";

export interface KindChoice {
  kind?: MediaKind;
  label: string;
  count: number;
}

export function KindChips({ active, choices }: { active?: MediaKind; choices: KindChoice[] }) {
  return (
    <nav aria-label="Filter by kind" className="flex flex-wrap items-center gap-2 max-[379px]:gap-1.5">
      {choices.map((choice) => {
        const isActive = choice.kind === active;
        return (
          <Link
            key={choice.kind ?? "all"}
            to="/"
            search={(prev) => ({ ...prev, kind: choice.kind })}
            activeOptions={{ exact: true, includeSearch: true }}
            className={`flex h-9 items-center gap-2 rounded-chip border px-4 font-ui text-ui font-medium whitespace-nowrap transition-colors duration-200 ease-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-[820px]:h-11 max-[379px]:px-3 ${
              isActive
                ? "border-ink-fill bg-ink-fill text-on-ink-fill"
                : "border-outline bg-paper-raised text-ink hover:bg-paper-low"
            }`}
          >
            {choice.label}
            <span className={`font-ui font-normal ${isActive ? "text-on-ink-fill" : "text-ink-variant"}`}>
              {choice.count}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function StorageCaption({
  storage,
  downloadedCount,
}: {
  storage?: { usage: number; quota: number } | null;
  downloadedCount: number;
}) {
  if (downloadedCount === 0 || !storage || storage.quota <= 0) return null;
  const pct = Math.min(100, Math.round((storage.usage / storage.quota) * 100));
  return (
    <p
      className="text-micro text-ink-variant"
      title={`${formatBytes(storage.usage)} used of ${formatBytes(storage.quota)} available on this device`}
    >
      {formatBytes(storage.usage)} offline &middot; {pct}% of device storage
    </p>
  );
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${exponent === 0 ? value : value.toFixed(value < 10 ? 1 : 0)} ${units[exponent]}`;
}
