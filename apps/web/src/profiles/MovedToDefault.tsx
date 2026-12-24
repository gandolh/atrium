import { Fragment } from "react";

export function MovedToDefault({
  name,
  defaultName,
  noteCount,
  projectCount,
}: {
  name: string;
  defaultName: string;
  noteCount: number;
  projectCount: number;
}) {
  const counted = [
    { count: noteCount, noun: "note" },
    { count: projectCount, noun: "LaTeX project" },
  ].filter((part) => part.count > 0);

  return (
    <>
      <span className="font-semibold text-ink">{name}</span> has{" "}
      {counted.map(({ count, noun }, i) => (
        <Fragment key={noun}>
          {i > 0 && " and "}
          <span className="tabular-nums">{count}</span> {noun}
          {count === 1 ? "" : "s"}
        </Fragment>
      ))}
      . Deleting will move {noteCount + projectCount === 1 ? "it" : "them"} to{" "}
      <span className="font-semibold text-ink">{defaultName}</span>. Reading progress is still permanently removed.
    </>
  );
}
