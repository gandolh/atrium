import { usePlaybackStore, type PlaybackItem } from "../store/playback-store";
import { mediaFileUrl } from "./media-url";
import { PlayerDock } from "./PlayerDock";
import { usePlaybackElement } from "./use-playback-element";

export function PlaybackHost() {
  const item = usePlaybackStore((s) => s.item);
  const profileId = usePlaybackStore((s) => s.profileId);
  const output = usePlaybackStore((s) => s.output);

  return (
    <>
      {item && output === "dock" ? (
        <DockAudio key={`${profileId ?? ""}|${item.id}`} item={item} profileId={profileId} />
      ) : null}
      <PlayerDock />
    </>
  );
}

function DockAudio({ item, profileId }: { item: PlaybackItem; profileId: string | null }) {
  const { mediaRef, handlers } = usePlaybackElement<HTMLAudioElement>(item, profileId);
  return <audio ref={mediaRef} src={mediaFileUrl(item.id)} preload="metadata" className="hidden" {...handlers} />;
}
