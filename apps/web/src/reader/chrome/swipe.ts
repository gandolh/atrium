const MIN_DISTANCE_PX = 48;
const HORIZONTAL_BIAS = 1.5;
const MAX_DURATION_MS = 600;

export function resolveSwipe(dx: number, dy: number, elapsedMs: number): "prev" | "next" | null {
  if (elapsedMs > MAX_DURATION_MS) return null;
  if (Math.abs(dx) < MIN_DISTANCE_PX) return null;
  if (Math.abs(dx) < Math.abs(dy) * HORIZONTAL_BIAS) return null;
  return dx < 0 ? "next" : "prev";
}

const TAP_ZONE_FRACTION = 0.3;

export function resolveTapZone(xFraction: number): "prev" | "next" | "toggle" {
  if (xFraction <= TAP_ZONE_FRACTION) return "prev";
  if (xFraction >= 1 - TAP_ZONE_FRACTION) return "next";
  return "toggle";
}
