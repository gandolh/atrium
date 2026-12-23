import type { FailedUpload } from "../lib/use-library";

export function FailedUploads({ failed, className }: { failed: FailedUpload[]; className: string }) {
  if (failed.length === 0) return null;
  return (
    <ul role="alert" className={className}>
      {failed.map(({ name, reason }, i) => (
        <li key={i} className="wrap-anywhere">
          <span className="font-semibold">{name}</span>: {reason}
        </li>
      ))}
    </ul>
  );
}
