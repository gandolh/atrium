import { useEffect, useMemo, useState } from "react";
import type { LibraryBook } from "@ebook-reader/shared";

import { useActiveProfileId } from "../lib/auth";
import { coverUrl } from "../lib/library-api";
import { playbackItemFromBook, usePlaybackStore } from "../store/playback-store";
import { MediaFrame } from "./MediaFrame";
import { PlayPauseButton, ScrubTrack, SkipButton, TimeReadout } from "./transport";

export function AudioPlayer({ book }: { book: LibraryBook }) {
  const load = usePlaybackStore((s) => s.load);
  const item = useMemo(() => playbackItemFromBook(book), [book]);
  const isCurrent = usePlaybackStore((s) => s.item?.id === book.id);
  const profileId = useActiveProfileId();
  const [openedAs] = useState(profileId);

  useEffect(() => {
    if (item) load(item, openedAs, { autoplay: true });
  }, [item, openedAs, load]);

  return (
    <MediaFrame title={book.title} subtitle={book.author}>
      <div className="flex w-full max-w-sm flex-col items-center gap-8">
        <AudioArt book={book} />
        {isCurrent ? (
          <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <ScrubTrack />
              <TimeReadout split />
            </div>
            <div className="flex items-center justify-center gap-5">
              <SkipButton direction="back" />
              <PlayPauseButton size="lg" />
              <SkipButton direction="forward" />
            </div>
          </div>
        ) : null}
      </div>
    </MediaFrame>
  );
}

function AudioArt({ book }: { book: LibraryBook }) {
  const [imgFailed, setImgFailed] = useState(false);
  const showArt = book.hasCover && !imgFailed;
  return (
    <div className="aspect-square w-full max-w-xs overflow-hidden rounded-cover border border-line-soft bg-tint-music shadow-l1">
      {showArt ? (
        <img
          src={coverUrl(book.id, book.coverVersion)}
          alt=""
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center px-4 text-center font-display text-lg leading-tight font-semibold text-ink">
          {book.title}
        </span>
      )}
    </div>
  );
}
