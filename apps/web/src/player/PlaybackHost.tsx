import { usePlaybackStore, type PlaybackItem } from "../store/playback-store";
import { mediaFileUrl } from "./media-url";
import { PlayerDock } from "./PlayerDock";
import { usePlaybackElement } from "./use-playback-element";

export function PlaybackHost() {
  const item = usePlaybackStore((s) => s.item);
  const output = usePlaybackStore((s) => s.output);

  return (
    <>
      {item && output === "dock" ? <DockAudio key={item.id} item={item} /> : null}
      <PlayerDock />
    </>
  );
}

function DockAudio({ item }: { item: PlaybackItem }) {
  const { mediaRef, handlers } = usePlaybackElement<HTMLAudioElement>(item);
  return <audio ref={mediaRef} src={mediaFileUrl(item.id)} preload="metadata" className="hidden" {...handlers} />;
}
