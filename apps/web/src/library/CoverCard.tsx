import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { lookupSourceForKind, type LibraryBook, type MediaKind } from "@ebook-reader/shared";

import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/Menu";
import { coverUrl, downloadUrl } from "../lib/library-api";
import { saveDownload } from "../lib/save-download";
import { coverLayoutId } from "../lib/cover-layout-id";
import { useMotionTransition } from "../lib/motion";
import { formatTime } from "../player/format-time";
import type { OfflineDownloadStatus } from "../lib/use-library";
import { CoverFallback } from "./CoverFallback";
import { LookupDialog } from "./LookupDialog";
import { OfflineToggle } from "./OfflineToggle";

export interface CoverOfflineProps {
  state: OfflineDownloadStatus;
  progress: number | null | undefined;
  canDownload: boolean;
  onDownload: () => void;
  onRemove: () => void;
}

export interface CoverDiscordProps {
  players: readonly { guildId: string; guildName: string }[];
  onAdd: (book: LibraryBook, guildId: string) => Promise<void>;
}

/**
 * Kind → tint class (design.md "Kind tints"), spelled out as full static
 * class names rather than built with a template literal — Tailwind's
 * compiler only picks up class names it can see literally in source, so
 * `` `bg-tint-${kind}` `` would silently ship unstyled.
 */
const TINT_CLASS: Record<MediaKind, string> = {
  book: "bg-tint-book",
  audio: "bg-tint-music",
  video: "bg-tint-video",
};

export function CoverCard({
  book,
  onOpen,
  onDelete,
  deleteDisabled = false,
  lookupDisabled = false,
  offline,
  discord,
}: {
  book: LibraryBook;
  onOpen: (book: LibraryBook) => void;
  onDelete: (book: LibraryBook) => void;
  deleteDisabled?: boolean;
  lookupDisabled?: boolean;
  offline?: CoverOfflineProps;
  discord?: CoverDiscordProps;
}) {
  const [queued, setQueued] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!queued) return;
    const id = window.setTimeout(() => setQueued(null), 4_000);
    return () => window.clearTimeout(id);
  }, [queued]);
  const [imgFailed, setImgFailed] = useState(false);
  const kind = book.kind ?? "book";
  const lookupSource = lookupSourceForKind(kind);
  const [lookupMounted, setLookupMounted] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const progressPct = Math.round(book.progress * 100);
  const durationLabel = book.durationSeconds != null ? formatTime(book.durationSeconds) : null;
  const expandTransition = useMotionTransition("expand");

  const mediaAspect = kind === "video" ? "aspect-[4/3]" : "aspect-[2/3]";
  const tintClass = TINT_CLASS[kind];
  const formatLabel = book.format.toUpperCase();
  const discordPlayers = kind === "audio" ? (discord?.players ?? []) : [];

  function addToDiscord(guildId: string, guildName: string) {
    discord
      ?.onAdd(book, guildId)
      .then(() => setQueued({ ok: true, text: `Added to ${guildName}'s queue` }))
      .catch(() => setQueued({ ok: false, text: `Couldn't add to ${guildName}'s queue` }));
  }

  return (
    <div
      className={`group flex min-w-0 flex-col rounded-tile border border-line ${tintClass} px-2 pt-2 pb-1 shadow-l1 transition-[transform,box-shadow] duration-300 ease-paper motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-lift`}
    >
      <div className={`relative ${mediaAspect} w-full`}>
        <button
          type="button"
          onClick={() => onOpen(book)}
          aria-label={`Open ${book.title}`}
          className="absolute inset-0 text-left focus-visible:outline-2 focus-visible:outline-accent"
        >
          <motion.div
            layoutId={kind === "book" ? coverLayoutId(book.id) : undefined}
            layout
            transition={expandTransition}
            className={`h-full w-full overflow-hidden rounded-cover ${book.format === "pdf" ? "border border-line bg-pdf-page" : ""}`}
          >
            <CoverArt book={book} imgFailed={imgFailed} onImgError={() => setImgFailed(true)} />
          </motion.div>

          {durationLabel && (
            <span className="absolute bottom-2 left-2 rounded-cover bg-ink-fill/75 px-2 py-1 font-ui text-micro leading-none text-on-ink-fill backdrop-blur-sm">
              {durationLabel}
            </span>
          )}

          {progressPct > 0 && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] bg-line">
              <span className="block h-full bg-progress" style={{ width: `${progressPct}%` }} />
            </span>
          )}
        </button>

        {offline && kind === "book" && (
          <OfflineToggle
            bookTitle={book.title}
            state={offline.state}
            progress={offline.progress}
            canDownload={offline.canDownload}
            onDownload={offline.onDownload}
            onRemove={offline.onRemove}
          />
        )}
      </div>

      <div className="flex min-h-16 items-start gap-1 pt-2 pl-1">
        <div className="min-w-0 flex-1">
          <p title={book.title} className="font-ui text-ui font-semibold wrap-anywhere text-ink">
            {book.title}
          </p>
          <p className="flex flex-wrap gap-x-3 text-ui font-normal wrap-anywhere text-ink-variant">
            {book.author && <span>{book.author}</span>}
            <span>{formatLabel}</span>
          </p>
          {queued && (
            <p role="status" className={`text-xs ${queued.ok ? "text-ink-variant" : "text-danger"}`}>
              {queued.text}
            </p>
          )}
        </div>

        <Menu modal={false}>
          <MenuTrigger
            ref={menuTrigger}
            aria-label={`More actions for ${book.title}`}
            className="-mt-1 -mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-card text-ink transition hover:bg-paper-raised focus-visible:outline-2 focus-visible:outline-accent max-[820px]:-mt-2 max-[820px]:-mr-2 max-[820px]:h-11 max-[820px]:w-11"
          >
            <DotsGlyph className="h-[18px] w-[18px]" />
          </MenuTrigger>
          <MenuPopup
            align="end"
            className="w-48 overflow-hidden rounded-card border border-line bg-paper-raised font-ui shadow-float"
          >
            {lookupSource && (
              <MenuItem
                disabled={lookupDisabled}
                onClick={() => {
                  setLookupMounted(true);
                  setLookupOpen(true);
                }}
                title={lookupDisabled ? "Looking up requires a connection" : undefined}
                className={`block w-full cursor-default px-3 py-2 text-left text-sm outline-none ${
                  lookupDisabled ? "cursor-not-allowed text-ink-variant" : "text-ink data-[highlighted]:bg-paper-low"
                }`}
              >
                {lookupDisabled ? "Look up (requires connection)" : "Look up…"}
              </MenuItem>
            )}
            <MenuItem
              disabled={lookupDisabled}
              onClick={() => saveDownload(downloadUrl(book.id))}
              title={lookupDisabled ? "Downloading requires a connection" : undefined}
              className={`block w-full cursor-default px-3 py-2 text-left text-sm outline-none ${
                lookupDisabled ? "cursor-not-allowed text-ink-variant" : "text-ink data-[highlighted]:bg-paper-low"
              }`}
            >
              {lookupDisabled ? "Download (requires connection)" : "Download"}
            </MenuItem>
            {discordPlayers.length === 1 && (
              <MenuItem
                onClick={() => addToDiscord(discordPlayers[0].guildId, discordPlayers[0].guildName)}
                className="block w-full cursor-default px-3 py-2 text-left text-sm text-ink outline-none data-[highlighted]:bg-paper-low"
              >
                Add to Discord queue
              </MenuItem>
            )}
            {discordPlayers.length > 1 && (
              <MenuGroup className="border-b border-line-soft py-1">
                <MenuGroupLabel className="px-3 pt-1 pb-0.5 text-micro font-semibold text-ink-variant">
                  Add to Discord queue
                </MenuGroupLabel>
                {discordPlayers.map((player) => (
                  <MenuItem
                    key={player.guildId}
                    onClick={() => addToDiscord(player.guildId, player.guildName)}
                    className="block w-full cursor-default px-3 py-1.5 text-left text-sm wrap-anywhere text-ink outline-none data-[highlighted]:bg-paper-low"
                  >
                    {player.guildName}
                  </MenuItem>
                ))}
              </MenuGroup>
            )}
            <MenuItem
              disabled={deleteDisabled}
              onClick={() => onDelete(book)}
              title={deleteDisabled ? "Removing requires a connection" : undefined}
              className={`block w-full cursor-default px-3 py-2 text-left text-sm outline-none ${
                deleteDisabled
                  ? "cursor-not-allowed text-ink-variant"
                  : "text-danger data-[highlighted]:bg-danger-soft/50"
              }`}
            >
              {deleteDisabled ? "Remove (requires connection)" : "Remove"}
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>

      {lookupSource && lookupMounted && (
        <LookupDialog
          book={book}
          source={lookupSource}
          open={lookupOpen}
          onOpenChange={setLookupOpen}
          onClosed={() => setLookupMounted(false)}
          returnFocus={menuTrigger}
        />
      )}
    </div>
  );
}

export function CoverArt({
  book,
  imgFailed,
  onImgError,
}: {
  book: LibraryBook;
  imgFailed: boolean;
  onImgError: () => void;
}) {
  const kind = book.kind ?? "book";
  const showImage = book.hasCover && !imgFailed;

  if (kind === "audio") {
    return showImage ? (
      <div className="flex h-full w-full items-center justify-center">
        <img
          src={coverUrl(book.id, book.coverVersion)}
          alt=""
          onError={onImgError}
          className="aspect-square max-h-full max-w-full object-cover"
        />
      </div>
    ) : (
      <CoverFallback title={book.title} kind="audio" />
    );
  }

  if (kind === "video") {
    return showImage ? (
      <div className="flex h-full w-full items-center justify-center">
        <img
          src={coverUrl(book.id, book.coverVersion)}
          alt=""
          onError={onImgError}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    ) : (
      <CoverFallback title={book.title} kind="video" />
    );
  }

  const isPdf = book.format === "pdf";
  return showImage ? (
    <img
      src={coverUrl(book.id, book.coverVersion)}
      alt=""
      onError={onImgError}
      className={isPdf ? "h-full w-full object-contain object-bottom pt-11" : "h-full w-full object-cover"}
    />
  ) : (
    <CoverFallback title={book.title} kind={kind} />
  );
}

function DotsGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <circle cx="12" cy="5" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="12" cy="19" r="1.6" />
    </svg>
  );
}
