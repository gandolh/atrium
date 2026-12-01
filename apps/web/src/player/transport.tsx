import type { ReactNode } from "react";

import { usePlaybackStore } from "../store/playback-store";
import { formatTime } from "./format-time";

const SKIP_SECONDS = 15;

export function PlayPauseButton({ size = "sm" }: { size?: "sm" | "lg" }) {
  const playing = usePlaybackStore((s) => s.playing);
  const toggle = usePlaybackStore((s) => s.toggle);
  const large = size === "lg";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? "Pause" : "Play"}
      className={`grid shrink-0 place-items-center rounded-card bg-ink-fill text-on-ink-fill transition-opacity ease-paper hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none ${
        large ? "h-14 w-14" : "h-9 w-9"
      }`}
    >
      {playing ? (
        <PauseIcon className={large ? "h-6 w-6" : "h-[18px] w-[18px]"} />
      ) : (
        <PlayIcon className={large ? "h-6 w-6" : "h-[18px] w-[18px]"} />
      )}
    </button>
  );
}

export function SkipButton({ direction }: { direction: "back" | "forward" }) {
  const nudge = usePlaybackStore((s) => s.nudge);
  const back = direction === "back";
  return (
    <IconButton
      label={back ? `Back ${SKIP_SECONDS} seconds` : `Forward ${SKIP_SECONDS} seconds`}
      onClick={() => nudge(back ? -SKIP_SECONDS : SKIP_SECONDS)}
    >
      <SkipIcon className="h-[18px] w-[18px]" flip={back} />
    </IconButton>
  );
}

export function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-card text-ink-variant transition-colors ease-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
    >
      {children}
    </button>
  );
}

export function ScrubTrack({ className = "" }: { className?: string }) {
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const storeDuration = usePlaybackStore((s) => s.duration);
  const itemDuration = usePlaybackStore((s) => s.item?.durationSeconds ?? null);
  const seek = usePlaybackStore((s) => s.seek);

  const duration = storeDuration > 0 ? storeDuration : (itemDuration ?? 0);
  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      className={`relative h-3 min-w-0 rounded-card has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${className}`}
    >
      <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-paper-container">
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <span
        aria-hidden
        className="absolute top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
        style={{ left: `${pct}%` }}
      />
      <input
        type="range"
        min={0}
        max={duration > 0 ? duration : 0}
        step={0.5}
        value={Math.min(currentTime, duration > 0 ? duration : 0)}
        disabled={duration <= 0}
        onChange={(event) => seek(Number(event.target.value))}
        aria-label="Seek"
        aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration > 0 ? duration : null)}`}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-default"
      />
    </div>
  );
}

export function TimeReadout({ className = "", split }: { className?: string; split?: boolean }) {
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const storeDuration = usePlaybackStore((s) => s.duration);
  const itemDuration = usePlaybackStore((s) => s.item?.durationSeconds ?? null);
  const duration = storeDuration > 0 ? storeDuration : (itemDuration ?? 0);
  const total = formatTime(duration > 0 ? duration : null);

  if (split) {
    return (
      <div className={`flex items-baseline justify-between text-xs text-ink-variant ${className}`}>
        <span>{formatTime(currentTime)}</span>
        <span>{total}</span>
      </div>
    );
  }
  return (
    <span className={`shrink-0 text-xs text-ink-variant ${className}`}>
      {formatTime(currentTime)}
      <span className="px-1">/</span>
      {total}
    </span>
  );
}

export function PlayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
    </svg>
  );
}

export function PauseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M8.5 5.5h3v13h-3zM12.5 5.5h3v13h-3z" fill="currentColor" />
    </svg>
  );
}

function SkipIcon({ className, flip }: { className?: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className={className}
      aria-hidden
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5a7 7 0 1 1-6.6 4.7M12 5 8.6 2.4M12 5 8.6 7.6" />
    </svg>
  );
}
