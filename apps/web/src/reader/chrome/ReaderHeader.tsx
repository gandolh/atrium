import { MOTION_MS } from "../../lib/motion";

export function ReaderHeader({
  title,
  detail,
  visible,
}: {
  title?: string | null;
  detail?: string | null;
  visible: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none flex items-start justify-between gap-6 px-6 py-3 text-ui font-normal text-reader-fg/80 transition-opacity ease-paper motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      style={{ transitionDuration: `${visible ? MOTION_MS.chromeIn : MOTION_MS.chromeOut}ms` }}
    >
      <span className="max-w-1/2 min-w-0 wrap-anywhere">{title ?? ""}</span>
      <span className="max-w-1/2 min-w-0 text-right wrap-anywhere">{detail ?? ""}</span>
    </div>
  );
}
