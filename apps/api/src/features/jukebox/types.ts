import type { AddedByKind, PlayerState, RepeatMode } from "@ebook-reader/shared";

export interface PlayerRow {
  guild_id: string;
  guild_name: string;
  voice_channel_id: string | null;
  voice_channel_name: string | null;
  voice_channels: string;
  state: PlayerState;
  play_id: number;
  current_book_id: string | null;
  current_from_playlist: number;
  position_ms: number;
  position_at: string | null;
  playlist_cursor_book_id: string | null;
  shuffle: number;
  shuffle_picks: string;
  repeat: RepeatMode;
  last_seen_at: string | null;
  idle_reported_at: string | null;
  failed_advances: number;
  failure: string | null;
  updated_at: string;
}

export interface QueueEntryRow {
  id: number;
  guild_id: string;
  book_id: string;
  sort_key: number;
  added_by_kind: AddedByKind;
  added_by_name: string;
  added_at: string;
}

export interface HistoryRow {
  id: number;
  guild_id: string;
  book_id: string;
  from_playlist: number;
  played_at: string;
}

export interface CommandRow {
  id: number;
  guild_id: string;
  body: string;
  created_at: string;
}

export interface TrackSourceRow {
  id: string;
  title: string;
  author: string | null;
  series: string | null;
  series_index: number | null;
  duration_seconds: number | null;
}
