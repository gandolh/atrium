import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { comparePlaylistOrder, type LibraryBook, type Player } from "@ebook-reader/shared";

import { useLibraryList } from "../lib/use-library";
import { ApiError } from "../lib/api-client";
import {
  addToQueue,
  changePlayerSettings,
  clearQueue,
  controlPlayer,
  fetchPlayers,
  moveQueueEntry,
  removeQueueEntry,
} from "./jukebox-api";

export const jukeboxPlayersKey = ["jukebox", "players"] as const;

const POLL_MS = 1_500;

export function useJukeboxPlayers({ poll }: { poll: boolean }) {
  return useQuery({
    queryKey: jukeboxPlayersKey,
    queryFn: fetchPlayers,
    refetchInterval: poll ? POLL_MS : false,
    staleTime: poll ? 0 : 60_000,
    retry: poll ? 3 : false,
  });
}

function usePlayerWrite<A>(write: (guildId: string, args: A) => Promise<Player>) {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: ({ guildId, args }: { guildId: string; args: A }) => write(guildId, args),
    onSuccess: (player) => {
      qc.setQueryData<Player[]>(jukeboxPlayersKey, (players) =>
        players?.some((p) => p.guildId === player.guildId)
          ? players.map((p) => (p.guildId === player.guildId ? player : p))
          : [...(players ?? []), player],
      );
    },
    onError: () => void qc.invalidateQueries({ queryKey: jukeboxPlayersKey }),
  });
}

export const useControl = () => usePlayerWrite(controlPlayer);
export const useSettings = () => usePlayerWrite(changePlayerSettings);
export const useAddToQueue = () => usePlayerWrite(addToQueue);
export const useRemoveFromQueue = () => usePlayerWrite(removeQueueEntry);
export const useMoveInQueue = () =>
  usePlayerWrite((guildId: string, { entryId, toIndex }: { entryId: number; toIndex: number }) =>
    moveQueueEntry(guildId, entryId, toIndex),
  );
export const useClearQueue = () => usePlayerWrite((guildId: string, _: undefined) => clearQueue(guildId));

export function jukeboxErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const code = (error.body as { error?: unknown } | undefined)?.error;
    if (code === "PLAYER_OFFLINE") return "The bot is offline, so nothing would act on that.";
    if (code === "NOT_IN_VOICE") return "Join a voice channel first: pick one and press Join.";
    if (code === "NOT_A_TRACK") return "That isn't a song.";
    if (code === "ENTRY_NOT_FOUND") return "That song already left the queue.";
    if (code === "PLAYER_NOT_FOUND") return "The bot no longer knows this server.";
  }
  return "Couldn't reach Atrium. Try again.";
}

export function usePlaylist(): { tracks: LibraryBook[]; isLoading: boolean; isError: boolean } {
  const { books, isLoading, isError } = useLibraryList("recent");
  const tracks = useMemo(
    () =>
      books
        .filter((book) => book.kind === "audio")
        .sort((a, b) => comparePlaylistOrder(playlistKey(a), playlistKey(b))),
    [books],
  );
  return { tracks, isLoading, isError };
}

function playlistKey(book: LibraryBook) {
  return {
    id: book.id,
    title: book.title,
    artist: book.author,
    album: book.series,
    trackNumber: book.seriesIndex,
  };
}

export function useLivePosition(player: Player | undefined): number {
  const playing = player?.state === "playing";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [playing]);
  if (!player) return 0;
  if (!playing || player.positionAt === null) return player.positionMs;
  return player.positionMs + Math.max(0, now - Date.parse(player.positionAt));
}
