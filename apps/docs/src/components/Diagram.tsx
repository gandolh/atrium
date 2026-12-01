import useBaseUrl from "@docusaurus/useBaseUrl";

interface Props {
  name: string;
  title: string;
  caption?: string;
  height?: number;
}

export default function Diagram({ name, title, caption, height = 760 }: Props) {
  const src = useBaseUrl(`/diagrams/${name}.html`);
  return (
    <figure className="doc-diagram">
      <iframe className="doc-diagram__frame" src={src} title={title} height={height} loading="lazy" />
      {caption && (
        <figcaption className="doc-diagram__caption">
          {caption} —{" "}
          <a href={src} target="_blank" rel="noopener">
            open full screen
          </a>
          , where search, tracing and the guided views are usable.
        </figcaption>
      )}
    </figure>
  );
}
