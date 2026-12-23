import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LibraryBook } from "@ebook-reader/shared";

import { useActiveProfileId } from "../lib/auth";
import { captureAndUploadVideoCover } from "../lib/video-cover";
import { playbackItemFromBook, usePlaybackStore, type PlaybackItem } from "../store/playback-store";
import { MediaFrame } from "./MediaFrame";
import { mediaFileUrl } from "./media-url";
import { usePlaybackElement } from "./use-playback-element";

export function VideoPlayer({ book }: { book: LibraryBook }) {
  const item = useMemo(() => playbackItemFromBook(book), [book]);

  return (
    <MediaFrame title={book.title} subtitle={book.author}>
      {item ? (
        <VideoSurface item={item} book={book} />
      ) : (
        <p className="text-reader-fg/80">This item can't be played as video.</p>
      )}
    </MediaFrame>
  );
}

function VideoSurface({ item, book }: { item: PlaybackItem; book: LibraryBook }) {
  const load = usePlaybackStore((s) => s.load);
  const releaseSurface = usePlaybackStore((s) => s.releaseSurface);
  const profileId = useActiveProfileId();
  const [openedAs] = useState(profileId);
  const { mediaRef, handlers } = usePlaybackElement<HTMLVideoElement>(item, openedAs);
  const qc = useQueryClient();
  const backfillAttempted = useRef<string | null>(null);

  useEffect(() => {
    load(item, openedAs, { autoplay: true, output: "surface" });
    return () => releaseSurface(item.id);
  }, [item, openedAs, load, releaseSurface]);

  const handlePlay = () => {
    handlers.onPlay();
    if (book.hasCover || backfillAttempted.current === book.id) return;
    void captureAndUploadVideoCover(book.id, {
      kind: "url",
      url: mediaFileUrl(book.id),
      crossOrigin: "anonymous",
    }).then((outcome) => {
      if (outcome.attempted || outcome.declined === "attempts-spent") {
        backfillAttempted.current = book.id;
      }
      if (outcome.stored) void qc.invalidateQueries({ queryKey: ["library"] });
    });
  };

  return (
    <video
      ref={mediaRef}
      src={mediaFileUrl(item.id)}
      controls
      playsInline
      preload="metadata"
      {...handlers}
      onPlay={handlePlay}
      className="max-h-[80vh] w-full max-w-4xl rounded-cover border border-line-soft bg-black shadow-l1"
    >
      Your browser doesn't support video playback.
    </video>
  );
}
